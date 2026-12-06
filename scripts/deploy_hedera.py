"""Simulate by default. Promote a Hedera address book only after verifying receipts."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import time

import httpx
from eth_account import Account

CONTRACTS = Path(__file__).resolve().parents[1] / "contracts"
HASHSCAN_TX = "https://hashscan.io/testnet/transaction/"
TARGETS = ("Guardian", "LendingPool", "RiskParams", "ScoreOracle", "StaticPriceOracle",
           "Sentinel", "collateralAsset", "debtAsset")


def rpc(method, params, url):
    response = httpx.post(url, json={"jsonrpc": "2.0", "id": 1, "method": method,
                                     "params": params}, timeout=30)
    response.raise_for_status()
    payload = response.json()
    if "error" in payload:
        raise RuntimeError(f"{method} returned an RPC error")
    return payload["result"]


def verify(url, root=CONTRACTS):
    pending = root / "deployments/296.pending"
    book = json.loads(pending.read_text())
    run = json.loads((root / "broadcast/Deploy.s.sol/296/run-latest.json").read_text())
    if int(book["chainId"]) != 296 or int(rpc("eth_chainId", [], url), 16) != 296:
        raise RuntimeError("Expected chain 296")
    created = {}
    hashes = []
    for tx in run["transactions"]:
        tx_hash = tx["hash"]
        for attempt in range(10):
            receipt = rpc("eth_getTransactionReceipt", [tx_hash], url)
            if receipt:
                break
            time.sleep(1)
        if not receipt or int(receipt["status"], 16) != 1:
            raise RuntimeError(f"Unconfirmed deployment transaction {tx_hash}")
        hashes.append(tx_hash)
        if receipt.get("contractAddress"):
            created[receipt["contractAddress"].lower()] = tx_hash
    for name in TARGETS:
        address = book[name]
        if address.lower() not in created or rpc("eth_getCode", [address, "latest"], url) in ("0x", "0x0"):
            raise RuntimeError(f"Missing creation receipt or bytecode for {name}")
    book["deploymentTransactions"] = hashes
    book["deploymentReceipts"] = {
        name: {"hash": created[book[name].lower()], "hashScan": HASHSCAN_TX + created[book[name].lower()]}
        for name in TARGETS
    }
    pending.write_text(json.dumps(book, indent=2) + "\n")
    pending.replace(root / "deployments/296.json")
    print("Confirmed address book at contracts/deployments/296.json")
    for name in TARGETS:
        print(f'{name} {book[name]} {book["deploymentReceipts"][name]["hashScan"]}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--broadcast", action="store_true")
    mode.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    url = os.getenv("HEDERA_TESTNET_RPC_URL") or "https://testnet.hashio.io/api"
    if int(rpc("eth_chainId", [], url), 16) != 296:
        raise SystemExit("Expected Hedera testnet (296)")
    if args.verify_only:
        verify(url)
        return
    env = {**os.environ, "HEDERA_TESTNET_RPC_URL": url, "KARMA_EXPECT_CHAIN": "296",
           "KARMA_WRITE_DEPLOYMENT": str(args.broadcast).lower(),
           "KARMA_SIMULATION": str(not args.broadcast).lower()}
    if not args.broadcast:
        env.pop("DEPLOYER_PRIVATE_KEY", None)
    elif not env.get("DEPLOYER_PRIVATE_KEY") or not env.get("MODEL_SIGNER_ADDRESS"):
        raise SystemExit("Set DEPLOYER_PRIVATE_KEY and MODEL_SIGNER_ADDRESS locally")
    cmd = ["forge", "script", "script/Deploy.s.sol:Deploy", "--rpc-url", "hedera_testnet", "--slow", "--legacy"]
    if args.broadcast:
        address = Account.from_key(env["DEPLOYER_PRIVATE_KEY"]).address
        if input(f"Deploy and seed Karma on Hedera testnet from {address}? Type BROADCAST: ") != "BROADCAST":
            raise SystemExit("Cancelled")
        cmd.append("--broadcast")
    subprocess.run(cmd, env=env, cwd=CONTRACTS, check=True)
    if args.broadcast:
        verify(url)


if __name__ == "__main__":
    main()
