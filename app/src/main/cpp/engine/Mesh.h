#pragma once
#include <GLES3/gl3.h>
#include <vector>

namespace fling {

// A plain colored box. Good enough to see blocks, the character capsule
// (as a box placeholder) and the Fling trajectory on screen; swap in real
// skinned meshes later without changing Renderer's draw call shape.
class BoxMesh {
public:
    void create();
    void destroy();
    void draw() const;

private:
    GLuint vao_ = 0, vbo_ = 0, ebo_ = 0;
    GLsizei indexCount_ = 0;
};

} // namespace fling
