#pragma once

#include <array>
#include <cstdint>
#include <vector>

namespace fling {
void publishAvatarAccessoryMesh(std::vector<float> vertices,
                                std::vector<uint32_t> indices,
                                const std::array<float, 8>& placement);
bool consumeAvatarAccessoryMesh(std::vector<float>& vertices,
                                std::vector<uint32_t>& indices,
                                std::array<float, 8>& placement);
}
