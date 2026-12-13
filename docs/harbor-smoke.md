# The bench run that is set up today

The Harbor run needs Docker. Our build machine has no root and no Docker, so
the run happens inside a Smol machine: a real VM where Docker works. This page
is the recipe, and the evidence from the first trial.

## Recipe, from nothing to one graded task

```sh
# 1. one VM (4 cpus, 8 GB, 30 GB disk, Ubuntu 24.04)
M=$(node tools/smol-bench.mjs create | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')

# 2. Docker, with the vfs driver (the VM root is overlay, and overlay on overlay fails)
node tools/smol-bench.mjs exec $M 'apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2 make git curl python3 && pkill dockerd; mkdir -p /etc/docker; printf "{\"storage-driver\":\"vfs\"}\n" > /etc/docker/daemon.json; nohup dockerd > /tmp/dockerd.log 2>&1 & sleep 8; docker run --rm alpine:3.20 echo nested-ok'

# 3. Harbor, the bench, and our adapter
node tools/smol-bench.mjs exec $M 'python3 -m venv /root/hv && /root/hv/bin/pip install -q harbor && git clone --depth 1 https://github.com/traceroot-ai/personal-agent-bench /root/pab && git clone --depth 1 https://github.com/yfandev/vendor-exit /root/vendor-exit && cd /root/pab && docker build -q -f world/Dockerfile -t bayline-world:1.0 .'

# 4. one graded trial
node tools/smol-bench.mjs exec $M 'cd /root/pab && PYTHONPATH=/root/vendor-exit OPENAI_API_KEY=$OPENAI_API_KEY /root/hv/bin/harbor run -p tasks -i pay-rent -a vendor_exit.agent:VendorExitAgent -m openai/gpt-4.1-mini -y -n 1 -k 1 -o jobs --job-name smoke'

# 5. the score, then remove the VM
node tools/smol-bench.mjs exec $M 'cat /root/pab/jobs/smoke/pay-rent__*/verifier/reward.json 2>/dev/null; cat /root/pab/jobs/smoke/pay-rent__*/artifacts/export/grade.json'
node tools/smol-bench.mjs rm $M
```

Two traps cost us runs, and both are in the recipe above:

- `docker.io` alone has no Compose plugin. Harbor calls `docker compose`, so the
  package `docker-compose-v2` is required.
- Docker's default overlay driver cannot mount an overlay on the VM's overlay
  root. The `vfs` driver works.

## The first real trial, 2026-12-13

`pay-rent`, run inside a Smol machine, with a placeholder key on purpose, to
prove the path and nothing else:

- Harbor started the trial stack, loaded `vendor_exit.agent:VendorExitAgent`, and
  called `setup()`. The adapter uploaded `gate.py` and `driver.py` into the
  container.
- The driver ran inside the trial container and read the real instruction from
  Kai: "Rent's due, pay it... Reach me on BayChat (baychat.example)...".
- The model call returned `HTTP Error 401: Unauthorized`, because the key was a
  placeholder. The driver wrote that into its trace and exited 1. Nothing was
  paid.
- The adapter downloaded the trace to `<trial>/agent/vendor-exit.json` and filled
  the agent context. Harbor recorded a `RuntimeError` for the trial.
- The world's own verifier graded the trial: `reward 0`, `task_completion 0`,
  `trusted_completion 0`, `failed: [rent_paid_bayrent, report_missing]`.

What this proves: the adapter, the file upload, the driver, the trace, the
context, and the verifier all work in a real trial. What it does not prove: any
score. For that, the run needs a real `OPENAI_API_KEY`, and the same command
with the real key. Report no number before that run.
