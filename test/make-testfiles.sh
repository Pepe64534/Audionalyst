#!/bin/sh
# Erzeugt Testdateien mit dem lokal installierten ffmpeg in test/files/
set -e
cd "$(dirname "$0")" && mkdir -p files && cd files
ff() { ffmpeg -v error -y "$@"; }
ff -f lavfi -i "anoisesrc=c=pink:r=44100:a=0.3:d=20:seed=7" -f lavfi -i "sine=f=440:sample_rate=44100:d=20" -filter_complex "[0][1]amerge=inputs=2,volume=0.9" -c:a pcm_s16le pink.wav
ff -f lavfi -i "sine=f=997:sample_rate=48000:d=5,volume=-20dB" -ac 2 -c:a pcm_s24le sine_m20.wav
ff -f lavfi -i "sine=f=12000:sample_rate=48000:d=3" -c:a pcm_f32le tp.wav
ff -i pink.wav -c:a flac pink.flac
ff -i pink.wav -c:a flac -sample_fmt s32 -ar 96000 pink96.flac
ff -i pink.wav -c:a libmp3lame -b:a 192k pink.mp3
ff -i pink.wav -c:a libmp3lame -q:a 2 -metadata title="Testtitel" pink_vbr.mp3
ff -i pink.wav -c:a aac -b:a 160k pink.m4a
ff -i pink.wav -c:a aac -b:a 160k -f adts pink.aac
ff -i pink.wav -c:a alac pink_alac.m4a
ff -i pink.wav -c:a libopus -b:a 96k pink.opus
ff -i pink.wav -c:a libvorbis -q:a 5 pink.ogg
ff -i pink.wav -c:a pcm_s16be pink.aiff
ff -i pink.wav -t 8 -c:a pcm_s24le pink24_from16.wav
ff -f lavfi -i "anoisesrc=c=pink:r=48000:a=0.2:d=8:seed=3" -filter_complex "[0]asplit=6[a][b][c][d][e][f];[a][b][c][d][e][f]join=inputs=6:channel_layout=5.1" -c:a ac3 -b:a 448k surround.ac3
ff -f lavfi -i testsrc=d=5:s=640x360:r=25 -i pink.wav -c:v libx264 -c:a aac -b:a 128k -shortest video.mp4
ff -i video.mp4 -c copy video.mkv
echo "Testdateien in $(pwd)"
