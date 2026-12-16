"""Print the LAN addresses of the dev server and write a QR code for each (a phone scans the one its Wi-Fi shares).
  python hd2d-mvp/tools/lan_qr.py [port=8677]
Needs qrcode (matrix only — no Pillow) and ffmpeg to turn the matrix into a PNG; without either it still prints the URLs.
"""
import shutil
import socket
import subprocess
import sys
from pathlib import Path

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8677
ROOT = Path(__file__).resolve().parents[2]


def default_ip():
    """The local address of the default route's interface: a phone on the same network usually shares it."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(('8.8.8.8', 80))  # sends nothing; asks the OS which local address the route would use
            return s.getsockname()[0]
    except OSError:
        return None


def private_ips():
    try:
        out = subprocess.run(['powershell', '-NoProfile', '-Command',
                              "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and "
                              "$_.IPAddress -notlike '169.254*' -and $_.PrefixOrigin -ne 'WellKnown' } | "
                              "ForEach-Object { '{0}|{1}' -f $_.IPAddress, $_.InterfaceAlias }"],
                             capture_output=True, text=True, timeout=25).stdout
        rows = []
        for line in out.splitlines():
            ip, _, alias = line.strip().partition('|')
            if ip and 'vEthernet' not in alias and 'VMware' not in alias and 'Loopback' not in alias:
                rows.append((ip, alias))
        return rows
    except Exception:
        return []


def qr_png(url, path):
    """qrcode's matrix → a PPM → ffmpeg's PNG. Avoids Pillow, which does not install cleanly here."""
    try:
        import qrcode
    except ImportError:
        return False
    exe = shutil.which('ffmpeg')
    if not exe:
        return False
    qr = qrcode.QRCode(border=2, box_size=1)
    qr.add_data(url)
    qr.make(fit=True)
    m = qr.get_matrix()
    h, w = len(m), len(m[0])
    ppm = path.with_suffix('.ppm')
    with open(ppm, 'wb') as f:
        f.write(b'P6\n%d %d\n255\n' % (w, h))
        f.write(b''.join(b'\x00\x00\x00' if cell else b'\xff\xff\xff' for row in m for cell in row))
    # 12 px per module, nearest neighbour: a scaled-down smooth QR still scans, a blurred one does not.
    r = subprocess.run([exe, '-y', '-loglevel', 'error', '-i', str(ppm),
                        '-vf', 'scale=iw*12:ih*12:flags=neighbor', str(path)], capture_output=True)
    ppm.unlink(missing_ok=True)
    return r.returncode == 0 and path.exists()


dflt = default_ip()
rows = private_ips()
if not rows:
    rows = [(dflt or '127.0.0.1', 'default')]
rows.sort(key=lambda r: r[0] != dflt)  # the default route's address first
print('On the phone, open one of these (the box it shares the Wi-Fi with):')
for ip, alias in rows:
    url = f'http://{ip}:{PORT}/hd2d-mvp/'
    print(f'  {url}   [{alias}]' + ('  <- 默认路由' if ip == dflt else ''))
    if qr_png(url, ROOT / f'扫码进入游戏-{ip}.png'):
        print(f'     QR: {ROOT / f"扫码进入游戏-{ip}.png"}')
