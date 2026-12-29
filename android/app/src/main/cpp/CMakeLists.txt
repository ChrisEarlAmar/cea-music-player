cmake_minimum_required(VERSION 3.22)
project(mp3tag LANGUAGES CXX C)

# Android's default CMake is 3.22.1. The explicit extraction-timestamp option
# requires 3.24; select modern extraction behavior when the tool supports it.
if(POLICY CMP0135)
  cmake_policy(SET CMP0135 NEW)
endif()

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

include(FetchContent)

# Pinned sources, downloaded once at configure time and checked by hash.
# TagLib is dual licensed LGPL-2.1 / MPL-1.1. utfcpp is BSL-1.0.
FetchContent_Declare(utfcpp
  URL https://github.com/nemtrif/utfcpp/archive/2d8e20b22dcb3e9b3c4f52103182ebda949c6089.tar.gz
  URL_HASH SHA256=406eaa9369a9050027763a7a0e0683d8e5fa28105738ae4622f2e7387c2a2684
  SOURCE_SUBDIR source-only-do-not-configure)
FetchContent_MakeAvailable(utfcpp)
set(utf8cpp_INCLUDE_DIR "${utfcpp_SOURCE_DIR}/source" CACHE PATH "" FORCE)

set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(BUILD_BINDINGS OFF CACHE BOOL "" FORCE)
set(BUILD_TESTING OFF CACHE BOOL "" FORCE)
foreach(feature APE ASF DSF MATROSKA MOD MP4 RIFF SHORTEN TRUEAUDIO VORBIS ZLIB)
  set(WITH_${feature} OFF CACHE BOOL "" FORCE)
endforeach()
set(CMAKE_DISABLE_FIND_PACKAGE_utf8cpp ON)

FetchContent_Declare(taglib
  URL https://github.com/taglib/taglib/archive/refs/tags/v2.3.2.tar.gz
  URL_HASH SHA256=cda2d6dac7f12a84e46fbb0907bb1a1ec0679e4722b5237576be5563e295244e)
FetchContent_MakeAvailable(taglib)

set(TAGLIB_INCLUDES
  ${taglib_BINARY_DIR}
  ${taglib_SOURCE_DIR}/taglib
  ${taglib_SOURCE_DIR}/taglib/toolkit
  ${taglib_SOURCE_DIR}/taglib/mpeg
  ${taglib_SOURCE_DIR}/taglib/mpeg/id3v1
  ${taglib_SOURCE_DIR}/taglib/mpeg/id3v2
  ${taglib_SOURCE_DIR}/taglib/mpeg/id3v2/frames)

if(ANDROID)
  add_library(mp3tag SHARED mp3tag_core.cpp mp3tag_jni.cpp)
  # 16 KB page-size support for current Android devices.
  target_link_options(mp3tag PRIVATE "-Wl,-z,max-page-size=16384")
  set(MP3TAG_TARGET mp3tag)
else()
  add_executable(mp3tag_cli mp3tag_core.cpp cli.cpp)
  set(MP3TAG_TARGET mp3tag_cli)
endif()

target_compile_definitions(${MP3TAG_TARGET} PRIVATE TAGLIB_STATIC)
target_include_directories(${MP3TAG_TARGET} PRIVATE ${TAGLIB_INCLUDES})
target_link_libraries(${MP3TAG_TARGET} PRIVATE tag)
