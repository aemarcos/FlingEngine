import os
from mcp.server.fastmcp import FastMCP

mcp = FastMCP(
    "Robad AI Tools",
    host="0.0.0.0",
    port=int(os.getenv("MCP_PORT", "8001")),
    stateless_http=True,
)


@mcp.tool()
def robad_server_status() -> dict:
    """Devuelve el estado general del servicio Robad AI."""
    return {
        "name": "Robad AI",
        "status": "online",
        "purpose": "Herramientas MCP iniciales del servidor Robad",
    }


@mcp.tool()
def robad_capabilities() -> list[str]:
    """Muestra las capacidades que el servidor tiene preparadas."""
    return [
        "chat con modelo local mediante Ollama",
        "cuentas Robad",
        "proyectos",
        "tareas",
        "registro de herramientas MCP",
        "generación de imágenes: requiere motor adicional",
        "generación de videos: requiere motor adicional",
    ]


if __name__ == "__main__":
    mcp.run(transport="streamable-http")
