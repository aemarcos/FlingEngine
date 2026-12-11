#pragma once
#include <string>
#include <GLES3/gl3.h>

namespace fling {

class Shader {
public:
    bool compile(const char* vertSrc, const char* fragSrc, std::string& errorOut);
    void use() const;
    GLint uniformLocation(const char* name) const;
    void setMat4(const char* name, const float* m) const;
    void setVec3(const char* name, float x, float y, float z) const;
    GLuint program() const { return program_; }
    void destroy();
    void abandon();
    ~Shader() = default;

private:
    static GLuint compileStage(GLenum stage, const char* src, std::string& errorOut);
    GLuint program_ = 0;
};

} // namespace fling
