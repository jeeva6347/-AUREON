"""Index the seekable source packets and extract native lossless stills."""
import argparse
import json
import re
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / 'assets/watch.mp4'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--index-only', action='store_true')
    args = parser.parse_args()
    info = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=codec_tag_string,width,height,r_frame_rate,extradata:packet=pts,pos,size,flags',
        '-show_data', '-of', 'json', source,
    ]))
    stream = info['streams'][0]
    packets = sorted(info['packets'], key=lambda packet: int(packet['pts']))
    if len(packets) != 240 or any('K' not in packet['flags'] for packet in packets):
        raise ValueError('Expected 240 independently decodable source frames')
    description = bytes.fromhex(''.join(
        re.split(r'\s{2,}', row.split(': ', 1)[1], maxsplit=1)[0].replace(' ', '')
        for row in stream['extradata'].strip().splitlines()
    ))
    manifest = {
        'width': stream['width'],
        'height': stream['height'],
        'fps': int(stream['r_frame_rate'].split('/')[0]) / int(stream['r_frame_rate'].split('/')[1]),
        'codec': stream['codec_tag_string'] + '.' + description[1:4].hex(),
        'description': list(description),
        'packets': [[int(packet['pos']), int(packet['size'])] for packet in packets],
    }
    (root / 'assets/watch-index.json').write_text(json.dumps(manifest, separators=(',', ':')) + '\n', encoding='utf-8')
    output = root / 'assets/watch-packets'
    output.mkdir(exist_ok=True)
    with source.open('rb') as stream_file:
        for index, (offset, size) in enumerate(manifest['packets']):
            stream_file.seek(offset)
            packet = stream_file.read(size)
            if len(packet) != size:
                raise ValueError(f'Incomplete source packet {index}')
            (output / f'{index:03d}.bin').write_bytes(packet)
    if not args.index_only:
        output = root / 'assets/watch-native'
        output.mkdir(exist_ok=True)
        subprocess.run([
            'ffmpeg', '-v', 'error', '-y', '-i', source, '-map', '0:v:0',
            '-vf', 'format=bgra', '-fps_mode', 'passthrough', '-c:v', 'libwebp',
            '-lossless', '1', '-compression_level', '4', '-start_number', '0',
            output / '%03d.webp',
        ], check=True)


if __name__ == '__main__':
    main()
