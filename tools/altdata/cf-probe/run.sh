#!/bin/bash
# Starts the probe on Cloudflare (wrangler dev --remote, nothing deployed) and asks it for every
# candidate address in batches. $1 = wrangler config, $2 = extra query (e.g. "&do=1"), $3 = out file
cd tools/altdata/cf-probe
npx -y wrangler@4.175.0 dev --remote -c "$1" --port 8787 > /tmp/wd.log 2>&1 &
for i in $(seq 1 60); do curl -s -o /dev/null http://localhost:8787/ && break; sleep 2; done
tail -5 /tmp/wd.log
cd ../../..
node -e '
const fs=require("fs"); const urls=[...new Set(fs.readdirSync("tools/altdata").filter(f=>new RegExp(process.env.ONLY||"^candidates.*\\.json$").test(f)).flatMap(f=>JSON.parse(fs.readFileSync("tools/altdata/"+f)).map(x=>x[1])))];
const b=[]; for(let i=0;i<urls.length;i+=6) b.push(JSON.stringify(urls.slice(i,i+6))); fs.writeFileSync("/tmp/batches.txt", b.join("\n"));'
: > "$3"
while read -r batch; do
  curl -s --max-time 170 "http://localhost:8787/?list=$(node -e 'console.log(encodeURIComponent(process.argv[1]))' "$batch")$2" >> "$3"; echo >> "$3"
done < /tmp/batches.txt
cat "$3" | head -c 3000
