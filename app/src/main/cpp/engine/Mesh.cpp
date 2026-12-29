#include "Mesh.h"
#include <vector>
#include <cmath>

namespace fling {

void BoxMesh::create() {
    static const float verts[] = {
        0.5f,-0.5f,-0.5f, 1,0,0,  0.5f, 0.5f,-0.5f, 1,0,0,  0.5f, 0.5f, 0.5f, 1,0,0,  0.5f,-0.5f, 0.5f, 1,0,0,
        -0.5f,-0.5f, 0.5f,-1,0,0, -0.5f, 0.5f, 0.5f,-1,0,0, -0.5f, 0.5f,-0.5f,-1,0,0, -0.5f,-0.5f,-0.5f,-1,0,0,
        -0.5f, 0.5f,-0.5f, 0,1,0,  -0.5f, 0.5f, 0.5f, 0,1,0,  0.5f, 0.5f, 0.5f, 0,1,0,  0.5f, 0.5f,-0.5f, 0,1,0,
        -0.5f,-0.5f, 0.5f, 0,-1,0, -0.5f,-0.5f,-0.5f, 0,-1,0, 0.5f,-0.5f,-0.5f, 0,-1,0, 0.5f,-0.5f, 0.5f, 0,-1,0,
        -0.5f,-0.5f, 0.5f, 0,0,1,  0.5f,-0.5f, 0.5f, 0,0,1,  0.5f, 0.5f, 0.5f, 0,0,1,  -0.5f, 0.5f, 0.5f, 0,0,1,
        0.5f,-0.5f,-0.5f, 0,0,-1, -0.5f,-0.5f,-0.5f, 0,0,-1, -0.5f, 0.5f,-0.5f, 0,0,-1, 0.5f, 0.5f,-0.5f, 0,0,-1,
    };
    static const float uv[] = {
        0.f,0.f, 0.f,1.f, 1.f,1.f, 1.f,0.f,
        0.f,0.f, 0.f,1.f, 1.f,1.f, 1.f,0.f,
        0.f,0.f, 0.f,1.f, 1.f,1.f, 1.f,0.f,
        0.f,0.f, 0.f,1.f, 1.f,1.f, 1.f,0.f,
        0.f,0.f, 0.f,1.f, 1.f,1.f, 1.f,0.f,
        0.f,0.f, 0.f,1.f, 1.f,1.f, 1.f,0.f
    };
    static const unsigned short idx[] = {
        0,1,2, 0,2,3, 4,5,6, 4,6,7, 8,9,10, 8,10,11,
        12,13,14, 12,14,15, 16,17,18, 16,18,19, 20,21,22, 20,22,23
    };
    indexCount_ = static_cast<GLsizei>(sizeof(idx) / sizeof(idx[0]));
    glGenVertexArrays(1, &vao_);
    glGenBuffers(1, &vbo_);
    glGenBuffers(1, &ebo_);
    glBindVertexArray(vao_);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_);
    std::vector<float> interleaved;
    interleaved.reserve(24u * 8u);
    for (size_t i = 0; i < 24u; ++i) {
        interleaved.insert(interleaved.end(), verts + i * 6u, verts + i * 6u + 6u);
        interleaved.push_back(uv[i * 2u]);
        interleaved.push_back(uv[i * 2u + 1u]);
    }
    glBufferData(GL_ARRAY_BUFFER, interleaved.size() * sizeof(float), interleaved.data(), GL_STATIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, ebo_);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, sizeof(idx), idx, GL_STATIC_DRAW);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 8 * sizeof(float), nullptr);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, 8 * sizeof(float), reinterpret_cast<void*>(3 * sizeof(float)));
    glEnableVertexAttribArray(3);
    glVertexAttribPointer(3, 2, GL_FLOAT, GL_FALSE, 8 * sizeof(float), reinterpret_cast<void*>(6 * sizeof(float)));
    glBindVertexArray(0);
}

void BoxMesh::draw() const {
    glBindVertexArray(vao_);
    glDrawElements(GL_TRIANGLES, indexCount_, GL_UNSIGNED_SHORT, nullptr);
    glBindVertexArray(0);
}

void BoxMesh::destroy() {
    if (ebo_) glDeleteBuffers(1, &ebo_);
    if (vbo_) glDeleteBuffers(1, &vbo_);
    if (vao_) glDeleteVertexArrays(1, &vao_);
    vao_ = vbo_ = ebo_ = 0;
    indexCount_ = 0;
}


void CylinderMesh::create() {
    constexpr int slices = 32;
    std::vector<float> vertices;
    std::vector<unsigned short> indices;
    vertices.reserve((slices + 1) * 2 * 6 + (slices + 2) * 2 * 6);
    indices.reserve(slices * 12);
    constexpr float pi = 3.14159265358979323846f;

    // Smooth cylindrical wall, with outward radial normals.
    for (int i = 0; i <= slices; ++i) {
        const float a = 2.f * pi * static_cast<float>(i) / static_cast<float>(slices);
        const float x = 0.5f * std::cos(a);
        const float z = 0.5f * std::sin(a);
        vertices.insert(vertices.end(), {x, -0.5f, z, std::cos(a), 0.f, std::sin(a)});
        vertices.insert(vertices.end(), {x,  0.5f, z, std::cos(a), 0.f, std::sin(a)});
    }
    for (int i = 0; i < slices; ++i) {
        const unsigned short a = static_cast<unsigned short>(i * 2);
        const unsigned short b = static_cast<unsigned short>(a + 1);
        const unsigned short c = static_cast<unsigned short>(a + 2);
        const unsigned short d = static_cast<unsigned short>(a + 3);
        indices.insert(indices.end(), {a, b, c, b, d, c});
    }

    // Flat top and bottom caps. Separate normals keep the silhouette crisp.
    const unsigned short topCenter = static_cast<unsigned short>(vertices.size() / 6);
    vertices.insert(vertices.end(), {0.f, 0.5f, 0.f, 0.f, 1.f, 0.f});
    const unsigned short topRing = static_cast<unsigned short>(vertices.size() / 6);
    for (int i = 0; i < slices; ++i) {
        const float a = 2.f * pi * static_cast<float>(i) / static_cast<float>(slices);
        vertices.insert(vertices.end(), {0.5f * std::cos(a), 0.5f, 0.5f * std::sin(a), 0.f, 1.f, 0.f});
    }
    const unsigned short bottomCenter = static_cast<unsigned short>(vertices.size() / 6);
    vertices.insert(vertices.end(), {0.f, -0.5f, 0.f, 0.f, -1.f, 0.f});
    const unsigned short bottomRing = static_cast<unsigned short>(vertices.size() / 6);
    for (int i = 0; i < slices; ++i) {
        const float a = 2.f * pi * static_cast<float>(i) / static_cast<float>(slices);
        vertices.insert(vertices.end(), {0.5f * std::cos(a), -0.5f, 0.5f * std::sin(a), 0.f, -1.f, 0.f});
    }
    for (int i = 0; i < slices; ++i) {
        const unsigned short t0 = static_cast<unsigned short>(topRing + i);
        const unsigned short t1 = static_cast<unsigned short>(topRing + ((i + 1) % slices));
        indices.insert(indices.end(), {topCenter, t1, t0});
        const unsigned short b0 = static_cast<unsigned short>(bottomRing + i);
        const unsigned short b1 = static_cast<unsigned short>(bottomRing + ((i + 1) % slices));
        indices.insert(indices.end(), {bottomCenter, b0, b1});
    }

    indexCount_ = static_cast<GLsizei>(indices.size());
    glGenVertexArrays(1, &vao_);
    glGenBuffers(1, &vbo_);
    glGenBuffers(1, &ebo_);
    glBindVertexArray(vao_);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_);
    glBufferData(GL_ARRAY_BUFFER, vertices.size() * sizeof(float), vertices.data(), GL_STATIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, ebo_);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, indices.size() * sizeof(unsigned short), indices.data(), GL_STATIC_DRAW);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 6 * sizeof(float), nullptr);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, 6 * sizeof(float), reinterpret_cast<void*>(3 * sizeof(float)));
    glBindVertexArray(0);
}

void CylinderMesh::draw() const {
    glBindVertexArray(vao_);
    glDrawElements(GL_TRIANGLES, indexCount_, GL_UNSIGNED_SHORT, nullptr);
    glBindVertexArray(0);
}

void CylinderMesh::destroy() {
    if (ebo_) glDeleteBuffers(1, &ebo_);
    if (vbo_) glDeleteBuffers(1, &vbo_);
    if (vao_) glDeleteVertexArrays(1, &vao_);
    vao_ = vbo_ = ebo_ = 0;
    indexCount_ = 0;
}

void ConeMesh::create() {
    constexpr int slices = 12;
    constexpr float pi = 3.14159265358979323846f;
    std::vector<float> vertices;
    std::vector<unsigned short> indices;
    vertices.reserve(static_cast<size_t>(slices) * 3u * 6u +
                     static_cast<size_t>(slices + 1) * 6u);
    indices.reserve(static_cast<size_t>(slices) * 6u);

    // Each side is one flat-shaded triangular face, producing a clean low-poly silhouette.
    for (int i = 0; i < slices; ++i) {
        const float a0 = 2.f * pi * static_cast<float>(i) / static_cast<float>(slices);
        const float a1 = 2.f * pi * static_cast<float>(i + 1) / static_cast<float>(slices);
        const float x0 = 0.5f * std::cos(a0);
        const float z0 = 0.5f * std::sin(a0);
        const float x1 = 0.5f * std::cos(a1);
        const float z1 = 0.5f * std::sin(a1);

        const float ax = -x0, ay = 1.f, az = -z0;
        const float bx = x1 - x0, by = 0.f, bz = z1 - z0;
        float nx = ay * bz - az * by;
        float ny = az * bx - ax * bz;
        float nz = ax * by - ay * bx;
        const float normalLength = std::sqrt(nx * nx + ny * ny + nz * nz);
        if (normalLength > 0.0001f) {
            nx /= normalLength; ny /= normalLength; nz /= normalLength;
        }
        const unsigned short base = static_cast<unsigned short>(vertices.size() / 6u);
        vertices.insert(vertices.end(), {
            x0, -0.5f, z0, nx, ny, nz,
            0.f, 0.5f, 0.f, nx, ny, nz,
            x1, -0.5f, z1, nx, ny, nz
        });
        indices.insert(indices.end(), {base, static_cast<unsigned short>(base + 1),
                                        static_cast<unsigned short>(base + 2)});
    }

    // Separate downward-facing base triangles close the cone.
    const unsigned short baseCenter = static_cast<unsigned short>(vertices.size() / 6u);
    vertices.insert(vertices.end(), {0.f, -0.5f, 0.f, 0.f, -1.f, 0.f});
    const unsigned short ringStart = static_cast<unsigned short>(vertices.size() / 6u);
    for (int i = 0; i <= slices; ++i) {
        const float angle = 2.f * pi * static_cast<float>(i) / static_cast<float>(slices);
        vertices.insert(vertices.end(), {0.5f * std::cos(angle), -0.5f,
                                          0.5f * std::sin(angle), 0.f, -1.f, 0.f});
    }
    for (int i = 0; i < slices; ++i) {
        indices.insert(indices.end(), {baseCenter,
                static_cast<unsigned short>(ringStart + i + 1),
                static_cast<unsigned short>(ringStart + i)});
    }

    indexCount_ = static_cast<GLsizei>(indices.size());
    glGenVertexArrays(1, &vao_);
    glGenBuffers(1, &vbo_);
    glGenBuffers(1, &ebo_);
    glBindVertexArray(vao_);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_);
    glBufferData(GL_ARRAY_BUFFER, vertices.size() * sizeof(float), vertices.data(), GL_STATIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, ebo_);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, indices.size() * sizeof(unsigned short), indices.data(), GL_STATIC_DRAW);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 6 * sizeof(float), nullptr);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, 6 * sizeof(float),
                          reinterpret_cast<void*>(3 * sizeof(float)));
    glBindVertexArray(0);
}

void ConeMesh::draw() const {
    glBindVertexArray(vao_);
    glDrawElements(GL_TRIANGLES, indexCount_, GL_UNSIGNED_SHORT, nullptr);
    glBindVertexArray(0);
}

void ConeMesh::destroy() {
    if (ebo_) glDeleteBuffers(1, &ebo_);
    if (vbo_) glDeleteBuffers(1, &vbo_);
    if (vao_) glDeleteVertexArrays(1, &vao_);
    vao_ = vbo_ = ebo_ = 0;
    indexCount_ = 0;
}

void SphereMesh::create() {
    constexpr int rings = 16;
    constexpr int slices = 24;
    std::vector<float> vertices;
    std::vector<unsigned short> indices;
    vertices.reserve((rings + 1) * (slices + 1) * 6);
    indices.reserve(rings * slices * 6);
    constexpr float pi = 3.14159265358979323846f;

    for (int r = 0; r <= rings; ++r) {
        const float v = static_cast<float>(r) / rings;
        const float phi = v * pi;
        for (int s = 0; s <= slices; ++s) {
            const float u = static_cast<float>(s) / slices;
            const float theta = u * 2.f * pi;
            const float x = std::sin(phi) * std::cos(theta);
            const float y = std::cos(phi);
            const float z = std::sin(phi) * std::sin(theta);
            vertices.insert(vertices.end(), {x, y, z, x, y, z});
        }
    }
    for (int r = 0; r < rings; ++r) {
        for (int s = 0; s < slices; ++s) {
            const unsigned short a = static_cast<unsigned short>(r * (slices + 1) + s);
            const unsigned short b = static_cast<unsigned short>(a + slices + 1);
            // Reverse the usual UV-sphere order so front faces point outward with GL_CCW.
            indices.insert(indices.end(), {a, static_cast<unsigned short>(a + 1), b,
                                            static_cast<unsigned short>(a + 1), static_cast<unsigned short>(b + 1), b});
        }
    }
    indexCount_ = static_cast<GLsizei>(indices.size());
    glGenVertexArrays(1, &vao_);
    glGenBuffers(1, &vbo_);
    glGenBuffers(1, &ebo_);
    glBindVertexArray(vao_);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_);
    glBufferData(GL_ARRAY_BUFFER, vertices.size() * sizeof(float), vertices.data(), GL_STATIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, ebo_);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, indices.size() * sizeof(unsigned short), indices.data(), GL_STATIC_DRAW);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 6 * sizeof(float), nullptr);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, 6 * sizeof(float), reinterpret_cast<void*>(3 * sizeof(float)));
    glBindVertexArray(0);
}

void SphereMesh::draw() const {
    glBindVertexArray(vao_);
    glDrawElements(GL_TRIANGLES, indexCount_, GL_UNSIGNED_SHORT, nullptr);
    glBindVertexArray(0);
}

void SphereMesh::destroy() {
    if (ebo_) glDeleteBuffers(1, &ebo_);
    if (vbo_) glDeleteBuffers(1, &vbo_);
    if (vao_) glDeleteVertexArrays(1, &vao_);
    vao_ = vbo_ = ebo_ = 0;
    indexCount_ = 0;
}

} // namespace fling
