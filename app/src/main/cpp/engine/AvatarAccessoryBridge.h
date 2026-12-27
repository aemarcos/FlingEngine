#pragma once

#include <array>
#include <cstdint>
#include <vector>
#include <string>

namespace fling {
void publishAvatarAccessoryMesh(std::vector<float> vertices,
                                std::vector<uint32_t> indices,
                                const std::array<float, 8>& placement);
bool consumeAvatarAccessoryMesh(std::vector<float>& vertices,
                                std::vector<uint32_t>& indices,
                                std::array<float, 8>& placement);

// Full-body Robad default avatar. Each vertex is position(3), normal(3), color(4).
void publishDefaultAvatarMesh(std::vector<float> vertices,
                              std::vector<uint32_t> indices);
bool copyDefaultAvatarMesh(std::vector<float>& vertices,
                           std::vector<uint32_t>& indices);
void setDefaultAvatarGpuStatus(bool ready, const std::string& error);
bool isDefaultAvatarGpuReady();
std::string getDefaultAvatarGpuError();
}
