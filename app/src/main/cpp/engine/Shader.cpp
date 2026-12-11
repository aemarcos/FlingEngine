#include "Shader.h"
#include <vector>

namespace fling {

GLuint Shader::compileStage(GLenum stage, const char* src, std::string& errorOut) {
    GLuint id = glCreateShader(stage);
    glShaderSource(id, 1, &src, nullptr);
    glCompileShader(id);
    GLint ok = GL_FALSE;
    glGetShaderiv(id, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        GLint len = 0;
        glGetShaderiv(id, GL_INFO_LOG_LENGTH, &len);
        std::vector<char> log(len > 0 ? len : 1);
        glGetShaderInfoLog(id, len, nullptr, log.data());
        errorOut = std::string(log.data());
        glDeleteShader(id);
        return 0;
    }
    return id;
}

bool Shader::compile(const char* vertSrc, const char* fragSrc, std::string& errorOut) {
    GLuint v = compileStage(GL_VERTEX_SHADER, vertSrc, errorOut);
    if (!v) return false;
    GLuint f = compileStage(GL_FRAGMENT_SHADER, fragSrc, errorOut);
    if (!f) { glDeleteShader(v); return false; }

    program_ = glCreateProgram();
    glAttachShader(program_, v);
    glAttachShader(program_, f);
    glLinkProgram(program_);

    GLint linked = GL_FALSE;
    glGetProgramiv(program_, GL_LINK_STATUS, &linked);
    glDeleteShader(v);
    glDeleteShader(f);

    if (!linked) {
        GLint len = 0;
        glGetProgramiv(program_, GL_INFO_LOG_LENGTH, &len);
        std::vector<char> log(len > 0 ? len : 1);
        glGetProgramInfoLog(program_, len, nullptr, log.data());
        errorOut = std::string(log.data());
        glDeleteProgram(program_);
        program_ = 0;
        return false;
    }
    return true;
}

void Shader::use() const { glUseProgram(program_); }

GLint Shader::uniformLocation(const char* name) const {
    return glGetUniformLocation(program_, name);
}

void Shader::setMat4(const char* name, const float* m) const {
    glUniformMatrix4fv(uniformLocation(name), 1, GL_FALSE, m);
}

void Shader::setVec3(const char* name, float x, float y, float z) const {
    glUniform3f(uniformLocation(name), x, y, z);
}

void Shader::destroy() {
    if (program_) glDeleteProgram(program_);
    program_ = 0;
}

void Shader::abandon() {
    // The EGL context has already been lost; destroying the context releases
    // the driver objects, so only clear our stale numeric handle here.
    program_ = 0;
}

} // namespace fling
