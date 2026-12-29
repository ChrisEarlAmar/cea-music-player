"""Regenerates the MP3 test fixtures (generated tones only, safe to redistribute).

Needs ffmpeg and mutagen==1.48.1. Run from the repository root.
"""
import pathlib
import shutil
import subprocess

from mutagen.id3 import (APIC, COMM, ID3, PRIV, TALB, TCON, TDAT, TDRC, TIT2,
                         TPE1, TPE2, TPOS, TRCK, TXXX, TYER, USLT)

OUT = pathlib.Path("android/app/src/test/resources/fixtures")


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)


def tone(name, *codec):
    path = OUT / name
    ffmpeg("-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-ac", "1", *codec,
           "-map_metadata", "-1", "-id3v2_version", "0", "-write_id3v1", "0", str(path))
    return path


def picture(color):
    path = OUT / f"{color}.jpg"
    ffmpeg("-f", "lavfi", "-i", f"color={color}:size=32x32", "-frames:v", "1", str(path))
    return path.read_bytes()


def rich(path, version):
    tags = ID3()
    for frame in (TIT2, TPE1, TALB, TPE2, TCON):
        tags.add(frame(encoding=1, text=[f"Original {frame.__name__}"]))
    tags.add(TRCK(encoding=0, text=["2/12"]))
    tags.add(TPOS(encoding=0, text=["1/2"]))
    if version == 3:
        tags.add(TYER(encoding=0, text=["2001"]))
        tags.add(TDAT(encoding=0, text=["0305"]))
    else:
        tags.add(TDRC(encoding=3, text=["2001-05-03"]))
    tags.add(COMM(encoding=1, lang="eng", desc="", text=["a comment"]))
    tags.add(USLT(encoding=1, lang="eng", desc="", text="line one\nline two"))
    tags.add(TXXX(encoding=0, desc="replaygain_track_gain", text=["-3.20 dB"]))
    tags.add(PRIV(owner="cea.test", data=b"\x00\x01\xff\xe0binary"))
    tags.add(APIC(encoding=0, mime="image/jpeg", type=3, desc="front", data=picture("red")))
    tags.add(APIC(encoding=0, mime="image/jpeg", type=4, desc="back", data=picture("blue")))
    if version == 3:
        # update_to_v23 would merge TYER/TDAT, so save the frames exactly as added.
        tags.save(path, v2_version=3, v1=2)
    else:
        tags.save(path, v2_version=4, v1=0)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    cbr = ("-c:a", "libmp3lame", "-b:a", "32k")
    rich(tone("v23_rich.mp3", *cbr), 3)
    rich(tone("v24_rich.mp3", *cbr), 4)
    tone("untagged.mp3", *cbr)
    tone("vbr_untagged.mp3", "-c:a", "libmp3lame", "-q:a", "7")

    v1 = tone("v1_only.mp3", *cbr)
    block = b"TAG" + b"Old title".ljust(30, b"\0") + b"Old artist".ljust(30, b"\0") \
        + b"Old album".ljust(30, b"\0") + b"1999" + b"note".ljust(28, b"\0") + b"\0\x07\x0d"
    v1.write_bytes(v1.read_bytes() + block)

    v22 = tone("v22.mp3", *cbr)
    frame = b"TT2" + (6).to_bytes(3, "big") + b"\0Title"
    v22.write_bytes(b"ID3\x02\x00\x00\x00\x00\x00" + bytes([len(frame)]) + frame + v22.read_bytes())

    (OUT / "not_audio.mp3").write_bytes(b"this is not an mp3 file\n" * 40)
    shutil.copy(OUT / "red.jpg", OUT / "cover_a.jpg")
    (OUT / "cover_new.jpg").write_bytes(picture("green"))
    for extra in ("red.jpg", "blue.jpg", "green.jpg", "cover_a.jpg"):
        (OUT / extra).unlink(missing_ok=True)


if __name__ == "__main__":
    main()
