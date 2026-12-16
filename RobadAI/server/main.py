import base64
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
import urllib.error
import urllib.request
import uuid
from contextlib import contextmanager
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

APP_NAME = "Robad AI"
DB_PATH = os.getenv("ROBAD_DB_PATH", "/data/robad_ai.db")
SECRET = os.getenv("ROBAD_SECRET", "CHANGE_THIS_SECRET_BEFORE_PUBLIC_LAUNCH")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
TOKEN_SECONDS = 60 * 60 * 24 * 14

app = FastAPI(title=APP_NAME, version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@contextmanager
def db():
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    with db() as conn:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS users(
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            salt TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS projects(
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tasks(
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            done INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        );
        """)


@app.on_event("startup")
def startup():
    init_db()


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=128)


class ProjectInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)


class TaskInput(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)


class ChatInput(BaseModel):
    message: str = Field(min_length=1, max_length=12000)
    think_more: bool = False


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def make_token(user_id: str) -> str:
    payload = {"sub": user_id, "exp": int(time.time()) + TOKEN_SECONDS}
    encoded = b64url(json.dumps(payload, separators=(",", ":")).encode())
    signature = hmac.new(SECRET.encode(), encoded.encode(), hashlib.sha256).digest()
    return encoded + "." + b64url(signature)


def read_token(token: str) -> str:
    try:
        encoded, signature = token.split(".", 1)
        expected = b64url(hmac.new(SECRET.encode(), encoded.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            raise ValueError("invalid signature")
        padded = encoded + "=" * (-len(encoded) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode()))
        if int(payload["exp"]) < int(time.time()):
            raise ValueError("expired")
        return str(payload["sub"])
    except Exception:
        raise HTTPException(status_code=401, detail="Sesión inválida o expirada")


def current_user(authorization: Optional[str] = Header(default=None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Inicia sesión en tu cuenta Robad")
    return read_token(authorization[7:].strip())


def hash_password(password: str, salt: bytes) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 260000).hex()


@app.get("/health")
def health():
    return {"status": "ok", "service": APP_NAME, "version": "0.1.0", "model": OLLAMA_MODEL}


@app.post("/auth/register")
def register(data: Credentials):
    salt = secrets.token_bytes(16)
    user_id = str(uuid.uuid4())
    with db() as conn:
        try:
            conn.execute(
                "INSERT INTO users(id,username,salt,password_hash,created_at) VALUES(?,?,?,?,?)",
                (user_id, data.username, salt.hex(), hash_password(data.password, salt), int(time.time())),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail="Ese nombre de usuario ya existe")
    return {"access_token": make_token(user_id), "token_type": "bearer", "username": data.username}


@app.post("/auth/login")
def login(data: Credentials):
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE username=?", (data.username,)).fetchone()
    if row is None:
        raise HTTPException(status_code=401, detail="Usuario o contraseña incorrectos")
    salt = bytes.fromhex(row["salt"])
    if not hmac.compare_digest(hash_password(data.password, salt), row["password_hash"]):
        raise HTTPException(status_code=401, detail="Usuario o contraseña incorrectos")
    return {"access_token": make_token(row["id"]), "token_type": "bearer", "username": row["username"]}


@app.get("/me")
def me(user_id: str = Depends(current_user)):
    with db() as conn:
        row = conn.execute("SELECT id,username,created_at FROM users WHERE id=?", (user_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Cuenta no encontrada")
    return dict(row)


@app.get("/projects")
def list_projects(user_id: str = Depends(current_user)):
    with db() as conn:
        rows = conn.execute(
            "SELECT id,name,description,created_at FROM projects WHERE user_id=? ORDER BY created_at DESC",
            (user_id,),
        ).fetchall()
    return {"projects": [dict(r) for r in rows]}


@app.post("/projects")
def create_project(data: ProjectInput, user_id: str = Depends(current_user)):
    project_id = str(uuid.uuid4())
    with db() as conn:
        conn.execute(
            "INSERT INTO projects(id,user_id,name,description,created_at) VALUES(?,?,?,?,?)",
            (project_id, user_id, data.name.strip(), data.description.strip(), int(time.time())),
        )
    return {"id": project_id, "name": data.name.strip(), "description": data.description.strip()}


@app.get("/projects/{project_id}/tasks")
def list_tasks(project_id: str, user_id: str = Depends(current_user)):
    with db() as conn:
        project = conn.execute("SELECT id FROM projects WHERE id=? AND user_id=?", (project_id, user_id)).fetchone()
        if project is None:
            raise HTTPException(status_code=404, detail="Proyecto no encontrado")
        rows = conn.execute(
            "SELECT id,title,description,done,created_at FROM tasks WHERE project_id=? AND user_id=? ORDER BY created_at DESC",
            (project_id, user_id),
        ).fetchall()
    return {"tasks": [dict(r) for r in rows]}


@app.post("/projects/{project_id}/tasks")
def create_task(project_id: str, data: TaskInput, user_id: str = Depends(current_user)):
    with db() as conn:
        project = conn.execute("SELECT id FROM projects WHERE id=? AND user_id=?", (project_id, user_id)).fetchone()
        if project is None:
            raise HTTPException(status_code=404, detail="Proyecto no encontrado")
        task_id = str(uuid.uuid4())
        conn.execute(
            "INSERT INTO tasks(id,project_id,user_id,title,description,created_at) VALUES(?,?,?,?,?,?)",
            (task_id, project_id, user_id, data.title.strip(), data.description.strip(), int(time.time())),
        )
    return {"id": task_id, "title": data.title.strip(), "description": data.description.strip(), "done": False}


@app.post("/chat")
def chat(data: ChatInput, user_id: str = Depends(current_user)):
    del user_id
    system = (
        "Eres Robad AI, un asistente útil en español. Ayuda a planificar proyectos y resolver tareas. "
        "No afirmes haber ejecutado acciones externas si no las realizaste. "
        "No reveles razonamiento privado; presenta conclusiones y pasos claros."
    )
    if data.think_more:
        system += " Dedica más capacidad de respuesta a revisar supuestos, comprobar coherencia y dar una solución completa, sin mostrar razonamiento interno."
    payload = {
        "model": OLLAMA_MODEL,
        "stream": False,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": data.message},
        ],
        "options": {"num_predict": 1024 if data.think_more else 512, "temperature": 0.35},
    }
    request = urllib.request.Request(
        OLLAMA_URL + "/api/chat",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            result = json.loads(response.read().decode())
        answer = result.get("message", {}).get("content", "").strip()
        if not answer:
            raise ValueError("El modelo devolvió una respuesta vacía")
        return {"message": answer, "model": OLLAMA_MODEL, "provider": "ollama"}
    except urllib.error.URLError as exc:
        raise HTTPException(status_code=503, detail="El modelo local no está disponible. Comprueba Ollama y el modelo configurado.")
    except Exception as exc:
        raise HTTPException(status_code=502, detail="No se pudo completar la respuesta del modelo local.")


@app.get("/tools")
def tools(user_id: str = Depends(current_user)):
    del user_id
    return {
        "status": "ok",
        "mcp": "streamable-http",
        "tools": ["robad_server_status", "robad_capabilities"],
        "media_images": "needs_generator",
        "media_videos": "needs_generator",
    }


@app.post("/media/image")
def generate_image(user_id: str = Depends(current_user)):
    del user_id
    raise HTTPException(status_code=501, detail="Generador de imágenes no configurado en este servidor todavía.")


@app.post("/media/video")
def generate_video(user_id: str = Depends(current_user)):
    del user_id
    raise HTTPException(status_code=501, detail="Generador de videos no configurado en este servidor todavía.")
