#include <jni.h>

#include "mp3tag_core.h"

namespace {

// Uses the UTF-8 byte[] route: JNI's "modified UTF-8" mangles supplementary characters.
std::string bytes(JNIEnv *env, jbyteArray array) {
  if (array == nullptr) return {};
  const jsize size = env->GetArrayLength(array);
  std::string out(static_cast<size_t>(size), '\0');
  env->GetByteArrayRegion(array, 0, size, reinterpret_cast<jbyte *>(out.data()));
  return out;
}

}  // namespace

extern "C" JNIEXPORT jstring JNICALL
Java_dev_cea_musicplayer_metadata_NativeTagWriter_nativeApply(
    JNIEnv *env, jobject, jbyteArray path, jobjectArray keys, jobjectArray values,
    jint artworkAction, jbyteArray artwork, jbyteArray mime) {
  cea::EditRequest request;
  const jsize count = env->GetArrayLength(keys);
  for (jsize i = 0; i < count; ++i) {
    auto key = static_cast<jbyteArray>(env->GetObjectArrayElement(keys, i));
    auto value = static_cast<jbyteArray>(env->GetObjectArrayElement(values, i));
    if (value == nullptr) {
      request.fields[bytes(env, key)] = std::nullopt;
    } else {
      request.fields[bytes(env, key)] = bytes(env, value);
    }
    env->DeleteLocalRef(key);
    env->DeleteLocalRef(value);
  }
  request.artwork = static_cast<cea::ArtworkAction>(artworkAction);
  const std::string data = bytes(env, artwork);
  request.artworkData.assign(data.begin(), data.end());
  request.artworkMime = bytes(env, mime);
  return env->NewStringUTF(cea::applyEdits(bytes(env, path), request).c_str());
}
