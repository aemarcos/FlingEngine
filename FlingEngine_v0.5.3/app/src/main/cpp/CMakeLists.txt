cmake_minimum_required(VERSION 3.22.1)
project(flingengine)

add_library(flingengine SHARED
    main.cpp
    engine/Shader.cpp
    engine/Mesh.cpp
    engine/Renderer.cpp
    network/NetClient.cpp
    network/JNIBridge.cpp
)

target_include_directories(flingengine PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})

find_library(log-lib log)
find_library(android-lib android)
find_library(egl-lib EGL)
find_library(gles3-lib GLESv3)
find_library(jnigraphics-lib jnigraphics)

# android_native_app_glue.c lives in the NDK sysroot; CMake's NDK toolchain
# file already adds it to the include path, we just need to compile it in.
target_sources(flingengine PRIVATE
    ${ANDROID_NDK}/sources/android/native_app_glue/android_native_app_glue.c
)
target_include_directories(flingengine PRIVATE
    ${ANDROID_NDK}/sources/android/native_app_glue
)

target_link_libraries(flingengine
    ${log-lib} ${android-lib} ${egl-lib} ${gles3-lib} ${jnigraphics-lib}
)

target_compile_features(flingengine PRIVATE cxx_std_17)
