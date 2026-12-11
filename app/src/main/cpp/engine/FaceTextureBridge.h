#pragma once
#include <cstdint>
#include <vector>

namespace fling {
void publishNoobFaceTexture(std::vector<uint8_t> rgba, int width, int height);
bool consumeNoobFaceTexture(std::vector<uint8_t>& rgba, int& width, int& height);
}
