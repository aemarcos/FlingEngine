#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {
constexpr double kSpringStiffness = 8.0;
constexpr double kSpringDamping = 0.07;
constexpr double kDriveCoupling = 0.14;
constexpr double kBaseContactForce = 0.62;
constexpr double kMaxContactForce = 2.5;
constexpr double kMinScale = 0.7;
constexpr double kMaxScale = 1.4;

struct Vec2 {
  double x{0.0};
  double z{0.0};
};

struct ContactResult {
  bool touching{false};
  double dx{0.0};
  double dz{0.0};
  double distance{0.0};
  double scale{1.0};
  double contactDistance{0.0};
  double nx{0.0};
  double nz{0.0};
  double currentApproach{0.0};
  double otherApproach{0.0};
  double currentDriveApproach{0.0};
  double otherDriveApproach{0.0};
  double impactSpeed{0.0};
  double driveApproach{0.0};
  double penetration{0.0};
  double compressionVelocity{0.0};
  double springForce{0.0};
  double springImpulse{0.0};
};

double finiteOr(double value, double fallback) {
  return std::isfinite(value) ? value : fallback;
}

double clamp(double value, double low, double high) {
  return std::max(low, std::min(high, value));
}
double dot(Vec2 a, Vec2 b) { return a.x * b.x + a.z * b.z; }

double approachToward(Vec2 velocity, Vec2 normal) {
  return std::max(0.0, -dot(velocity, normal));
}
double approachFromOther(Vec2 velocity, Vec2 normal) {
  return std::max(0.0, dot(velocity, normal));
}

ContactResult solveSpringContact(const std::vector<double>& v) {
  ContactResult out;
  if (v.size() != 17) return out;

  const double cx = finiteOr(v[0], 0.0);
  const double cy = finiteOr(v[1], 0.0);
  const double cz = finiteOr(v[2], 0.0);
  const double cs = clamp(finiteOr(v[3], 1.0), kMinScale, kMaxScale);
  const Vec2 cv{finiteOr(v[4], 0.0), finiteOr(v[5], 0.0)};
  const Vec2 ci{finiteOr(v[6], 0.0), finiteOr(v[7], 0.0)};

  const double ox = finiteOr(v[8], 0.0);
  const double oy = finiteOr(v[9], 0.0);
  const double oz = finiteOr(v[10], 0.0);
  const double os = clamp(finiteOr(v[11], 1.0), kMinScale, kMaxScale);
  const Vec2 ov{finiteOr(v[12], 0.0), finiteOr(v[13], 0.0)};
  const Vec2 oi{finiteOr(v[14], 0.0), finiteOr(v[15], 0.0)};

  out.dx = cx - ox;
  out.dz = cz - oz;
  out.distance = std::hypot(out.dx, out.dz);
  out.scale = (cs + os) * 0.5;
  out.contactDistance = 1.52 * out.scale;
  const bool verticalOverlap = cy < oy + 4.35 * out.scale && cy + 4.35 * out.scale > oy;
  if (out.distance > out.contactDistance || !verticalOverlap) return out;

  out.touching = true;
  if (out.distance > 0.001) {
    out.nx = out.dx / out.distance;
    out.nz = out.dz / out.distance;
  } else {
    // Stable tie-breaker when two avatar roots occupy the exact same position.
    out.nx = finiteOr(v[16], 1.0) < 0.0 ? -1.0 : 1.0;
    out.nz = 0.0;
  }

  const Vec2 normal{out.nx, out.nz};
  out.currentApproach = approachToward(cv, normal);
  out.otherApproach = approachFromOther(ov, normal);
  out.currentDriveApproach = approachToward(ci, normal);
  out.otherDriveApproach = approachFromOther(oi, normal);
  out.impactSpeed = std::min(14.0, out.currentApproach + out.otherApproach);
  out.driveApproach = std::max(out.currentDriveApproach, out.otherDriveApproach);
  out.penetration = std::max(0.0, out.contactDistance - out.distance);
  out.compressionVelocity = out.currentApproach + out.otherApproach;

  // Classic spring-contact response: Hooke compression + velocity damping +
  // a small drive term so avatars can still push while held at the contact edge.
  const double elastic = kSpringStiffness * out.penetration;
  const double damping = kSpringDamping * out.compressionVelocity;
  const double drive = kDriveCoupling * out.driveApproach;
  out.springForce = clamp(kBaseContactForce + elastic + damping + drive,
                          0.55, kMaxContactForce);
  out.springImpulse = out.springForce / 60.0;
  return out;
}

bool parseNumbers(std::istringstream& input, std::vector<double>& values) {
  values.clear();
  std::string token;
  while (std::getline(input, token, ',')) {
    try {
      std::size_t used = 0;
      const double value = std::stod(token, &used);
      if (used != token.size() || !std::isfinite(value)) return false;
      values.push_back(value);
    } catch (...) {
      return false;
    }
  }
  return true;
}

void printContact(const ContactResult& c) {
  if (!c.touching) {
    std::cout << "NONE\n";
    return;
  }
  std::cout << "CONTACT" << std::setprecision(12)
            << ',' << c.dx << ',' << c.dz << ',' << c.distance << ',' << c.scale
            << ',' << c.contactDistance << ',' << 1
            << ',' << c.nx << ',' << c.nz
            << ',' << c.currentApproach << ',' << c.otherApproach
            << ',' << c.currentDriveApproach << ',' << c.otherDriveApproach
            << ',' << c.impactSpeed << ',' << c.driveApproach
            << ',' << c.penetration << ',' << c.compressionVelocity
            << ',' << c.springForce << ',' << c.springImpulse << '\n';
}
}  // namespace

int main() {
  std::ios::sync_with_stdio(false);
  std::cin.tie(nullptr);
  std::string line;
  while (std::getline(std::cin, line)) {
    if (line == "PING") {
      std::cout << "PONG,SPRING_PHYSICS_CPP,1\n" << std::flush;
      continue;
    }
    if (line == "QUIT") break;
    if (line.rfind("CONTACT,", 0) != 0) {
      std::cout << "ERROR,UNKNOWN_COMMAND\n" << std::flush;
      continue;
    }
    std::istringstream parser(line.substr(8));
    std::vector<double> values;
    if (!parseNumbers(parser, values) || values.size() != 17) {
      std::cout << "ERROR,INVALID_CONTACT_INPUT\n" << std::flush;
      continue;
    }
    printContact(solveSpringContact(values));
    std::cout.flush();
  }
  return 0;
}
