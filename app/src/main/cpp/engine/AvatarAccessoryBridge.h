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
void publishDefaultAvatarParts(std::array<std::vector<float>, 7> vertices,
                               std::array<std::vector<uint32_t>, 7> indices,
                               const std::array<float, 50>& pivots);
bool copyDefaultAvatarParts(std::array<std::vector<float>, 7>& vertices,
                            std::array<std::vector<uint32_t>, 7>& indices,
                            std::array<float, 50>& pivots);
void setDefaultAvatarGpuStatus(bool ready, const std::string& error);
bool isDefaultAvatarGpuReady();
std::string getDefaultAvatarGpuError();

struct AvatarThumbnailRequest {
    std::string cacheKey;
    std::string username;
    uint32_t shirtColorArgb = 0xFF416E9Cu;
};
void enqueueAvatarThumbnailRequest(const AvatarThumbnailRequest& request);
bool popAvatarThumbnailRequest(AvatarThumbnailRequest& request);
}
