uniform mat4 uVP; uniform mat4 uModel;
attribute vec3 aPos;
void main() { gl_Position = uVP * uModel * vec4(aPos, 1.0); }
