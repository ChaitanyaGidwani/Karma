"""Exercise the real worker CLI and deployment script against a disposable Anvil.

Only the model transport is a fixture. Accounts, typed attestations, receipts and
the risk transition run through the normal interfaces. Requires Foundry and Node 24+.
"""
import json
import os
from pathlib import Path
import shutil
import socket
import sqlite3
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx
import pytest
from eth_account import Account

from signer.attestation import Attestation, sign, calldata

ROOT = Path(__file__).resolve().parents[1]


def test_worker_repayments_and_restart(tmp_path):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    rpc = f"http://127.0.0.1:{port}"
    anvil = subprocess.Popen(["anvil", "--port", str(port), "--silent"],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    calls = []

    class Model(BaseHTTPRequestHandler):
        def do_POST(self):
            facts = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            calls.append(json.loads(facts["messages"][1]["content"]))
            answer = {"action": "REPAY", "rationale": "The allowed amount improves collateralization."}
            body = json.dumps({"choices": [{"message": {"content": json.dumps(answer)}}]}).encode()
            self.send_response(200)
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Model)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        for _ in range(100):
            try:
                if httpx.post(rpc, json={"jsonrpc": "2.0", "id": 1, "method": "eth_chainId",
                                         "params": []}).json()["result"] == "0x7a69":
                    break
            except httpx.ConnectError:
                time.sleep(.05)
        else:
            pytest.fail("Anvil failed to start")

        owner, signer, borrower, agent = (Account.create() for _ in range(4))
        for account in (owner, borrower, agent):
            r = httpx.post(rpc, json={"jsonrpc": "2.0", "id": 1, "method": "anvil_setBalance",
                                     "params": [account.address, hex(10**21)]})
            assert "error" not in r.json()

        contracts = tmp_path / "contracts"
        contracts.mkdir()
        for name in ("lib", "src", "script"):
            (contracts / name).symlink_to(ROOT / "contracts" / name)
        shutil.copy(ROOT / "contracts/foundry.toml", contracts)
        env = {**os.environ, "DEPLOYER_PRIVATE_KEY": owner.key.to_0x_hex(),
               "MODEL_SIGNER_ADDRESS": signer.address, "PROTOCOL_OWNER": owner.address,
               "KARMA_WRITE_DEPLOYMENT": "true", "POOL_SEED_USDC": "1000000000000"}
        cmd = ["forge", "script", "--root", str(contracts), "script/Deploy.s.sol:Deploy",
               "--offline", "--rpc-url", rpc, "--slow"]
        for options in ([], ["--broadcast"]):
            result = subprocess.run(cmd + options, cwd=contracts, env=env, capture_output=True, timeout=150)
            assert result.returncode == 0, "Foundry deployment failed during " + ("broadcast" if options else "simulation")
        book_path = contracts / "deployments/31337.json"
        book = json.loads(book_path.read_text())

        def send(account, to, *args):
            completed = subprocess.run(["cast", "send", "--rpc-url", rpc, "--json", "--private-key",
                                        account.key.to_0x_hex(), to, *args], capture_output=True)
            assert completed.returncode == 0, completed.stderr.decode()
            assert int(json.loads(completed.stdout)["status"], 16) == 1

        att = Attestation(wallet=borrower.address, score=600, modelVersion=1, featureHash="0x" + "11"*32,
                          expiry=int(time.time()) + 3000, nonce=1)
        sig = sign(att, 31337, book["ScoreOracle"], signer.key.to_0x_hex())
        send(borrower, book["ScoreOracle"], "--data", calldata(att, sig["signature"]))
        send(borrower, book["collateralAsset"], "drip()")
        send(borrower, book["collateralAsset"], "approve(address,uint256)", book["LendingPool"], str(10**18))
        send(borrower, book["LendingPool"], "depositCollateral(uint256)", str(10**18))
        send(borrower, book["LendingPool"], "borrow(uint256)", str(1000*10**6))
        send(borrower, book["debtAsset"], "approve(address,uint256)", book["Sentinel"], str(200*10**6))
        send(borrower, book["Sentinel"], "authorize(address,uint256,uint256,uint256)", agent.address,
             str(200*10**6), str(200*10**6), str(int(time.time()) + 1800))

        db = tmp_path / "decisions.sqlite"
        cfg = {**env, "SENTINEL_RPC_URL": rpc, "KARMA_CHAIN_ID": "31337", "SENTINEL_DB": str(db),
               "SENTINEL_DEPLOYMENT": str(book_path), "SENTINEL_BORROWER": borrower.address,
               "SENTINEL_MODEL_URL": f"http://127.0.0.1:{server.server_port}", "SENTINEL_MODEL": "test-fixture",
               "SENTINEL_AGENT_KEY": agent.key.to_0x_hex()}
        live_model = os.getenv("SENTINEL_REHEARSAL_MODEL")
        cfg["SENTINEL_MODEL_KEY"] = ""
        if live_model:
            cfg.update(SENTINEL_MODEL_URL="http://127.0.0.1:11434/v1/chat/completions",
                       SENTINEL_MODEL=live_model)

        def tick(*flags):
            result = subprocess.run(["node", "agent/run.mts", "--once", *flags], cwd=ROOT/"web",
                                    env=cfg, capture_output=True, text=True, timeout=60)
            assert result.returncode == 0, result.stderr
            return json.loads(result.stdout.strip().splitlines()[-1])

        assert tick("--execute")["status"] == "HELD"
        assert not calls
        send(owner, book["StaticPriceOracle"], "setPrice(address,uint256)", book["collateralAsset"], str(1200*10**8))
        proposal = tick()
        assert proposal["status"] == "DRY_RUN" and proposal["risk"] == "CRITICAL"
        assert "hash" not in proposal
        verified = tick("--execute")
        assert verified["status"] == "VERIFIED"
        assert int(verified["actualAfter"]) > int(verified["actualBefore"])
        assert tick("--execute")["status"] == "HELD"
        with sqlite3.connect(db) as con:
            assert con.execute("select count(*) from decisions where json_extract(payload,'$.status')='VERIFIED'").fetchone() == (1,)
            # Reconstruct a crash after relay acceptance but before durable receipt recording.
            raw = httpx.post(rpc, json={"jsonrpc": "2.0", "id": 1, "method": "eth_getRawTransactionByHash",
                                        "params": [verified["hash"]]}).json()["result"]
            pending = {**verified, "status": "PENDING"}
            for field in ("actualAfter", "actualBefore", "receiptBlock"):
                pending.pop(field)
            con.execute("update decisions set raw=?, payload=? where json_extract(payload,'$.hash')=?",
                        (raw, json.dumps(pending), verified["hash"]))
        recovered = tick()
        assert recovered["hash"] == verified["hash"] and recovered["status"] == "VERIFIED"
        assert len(calls) == (0 if live_model else 2)
        if live_model:
            print(f'{live_model} chose {verified["action"]}: {verified["rationale"]}')
        print(f'Anvil receipt verified: {verified["risk"]}, {verified["actualBefore"]} to '
              f'{verified["actualAfter"]} bps, {verified["amount"]} debt atoms.')
    finally:
        anvil.terminate()
        anvil.wait(timeout=10)
        server.shutdown()
        server.server_close()
        thread.join()
