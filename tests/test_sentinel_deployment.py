"""The public address book must reflect successful deployment receipts."""
import json

import pytest

from scripts import deploy_hedera


@pytest.mark.parametrize("missing_code", [True, False])
def test_promote_only_confirmed_deployment(tmp_path, monkeypatch, missing_code):
    targets = {name: f"0x{i:040x}" for i, name in enumerate(deploy_hedera.TARGETS, start=1)}
    addresses = list(targets.values())
    hashes = [f"0x{i:064x}" for i in range(len(addresses))]
    deployment = tmp_path / "deployments"
    deployment.mkdir()
    staged = deployment / "296.pending"
    staged.write_text(json.dumps({"chainId": 296, **targets}))
    broadcast = tmp_path / "broadcast/Deploy.s.sol/296"
    broadcast.mkdir(parents=True)
    (broadcast / "run-latest.json").write_text(json.dumps({
        "transactions": [{"hash": value} for value in hashes]
    }))

    def read(method, params, url):
        if method == "eth_chainId":
            return hex(296)
        if method == "eth_getCode":
            return "0x" if missing_code and params[0] == targets["Sentinel"] else "0x6000"
        assert method == "eth_getTransactionReceipt"
        return {"status": "0x1", "contractAddress": addresses[hashes.index(params[0])]}

    monkeypatch.setattr(deploy_hedera, "rpc", read)
    public = deployment / "296.json"
    if missing_code:
        with pytest.raises(RuntimeError, match="Missing creation receipt or bytecode"):
            deploy_hedera.verify("fixture", tmp_path)
        assert staged.exists() and not public.exists()
    else:
        deploy_hedera.verify("fixture", tmp_path)
        confirmed = json.loads(public.read_text())
        assert confirmed["deploymentTransactions"] == hashes
        for name, tx_hash in zip(deploy_hedera.TARGETS, hashes):
            assert confirmed["deploymentReceipts"][name] == {
                "hash": tx_hash,
                "hashScan": "https://hashscan.io/testnet/transaction/" + tx_hash,
            }
        assert not staged.exists()
