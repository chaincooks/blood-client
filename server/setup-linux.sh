set -e
command -v clang >/dev/null || { sudo apt-get update -qq >/dev/null 2>&1; sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends clang lld libc6-dev libclang-rt-dev xz-utils bzip2 >/tmp/apt.log 2>&1 || tail -5 /tmp/apt.log; }
clang --version | head -1
mkdir -p /vercel/bc && cd /vercel/bc && tar xzf /tmp/src.tgz
curl -fsSLO https://raw.githubusercontent.com/anomalyco/blood/v0.0.21/tools/install/install.sh --output-dir /tmp
sh /tmp/install.sh --version 0.0.21 2>&1 | tail -4
export PATH="$HOME/.blood/bin:$PATH"
time ./install.sh 2>&1 | tail -8
time ./bin/bloodc build 2>&1 | tail -4
node tests/published.mjs || true
time blood test counter vault escrow 2>&1 | tail -4
