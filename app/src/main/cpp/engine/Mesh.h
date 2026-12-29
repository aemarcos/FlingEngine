#pragma once
#include <GLES3/gl3.h>

namespace fling {

class BoxMesh {
public:
    void create();
    void destroy();
    void draw() const;
private:
    GLuint vao_ = 0, vbo_ = 0, ebo_ = 0;
    GLsizei indexCount_ = 0;
};

class CylinderMesh {
public:
    void create();
    void destroy();
    void draw() const;
private:
    GLuint vao_ = 0, vbo_ = 0, ebo_ = 0;
    GLsizei indexCount_ = 0;
};

class ConeMesh {
public:
    void create();
    void destroy();
    void draw() const;
private:
    GLuint vao_ = 0, vbo_ = 0, ebo_ = 0;
    GLsizei indexCount_ = 0;
};

class SphereMesh {
public:
    void create();
    void destroy();
    void draw() const;
private:
    GLuint vao_ = 0, vbo_ = 0, ebo_ = 0;
    GLsizei indexCount_ = 0;
};

} // namespace fling
