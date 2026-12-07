"""Probe Railway state for this repo: deploys, domains, variables, repo triggers.

Queries live inline so PowerShell never has to quote them (PS 5.1 mangles
embedded double quotes in native argv). Token comes from $env:RAILWAY_TOKEN.

Usage:
    $env:RAILWAY_TOKEN = "..."; python scripts/railway_probe.py
"""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from railway_gql import gql  # noqa: E402

PROJECT = "c7a45590-0137-4889-840b-d20c60963778"
ENVIRONMENT = "a32f8c1f-c338-4ea2-a199-824962b5ceb2"
SERVICE = "e2a23880-378a-480f-af63-831aea64019d"


def show(name: str, query: str) -> None:
    print(f"== {name}")
    try:
        print(json.dumps(gql(query), indent=1, ensure_ascii=False)[:6000])
    except Exception as exc:  # noqa: BLE001 - report and keep probing
        print(f"!! {str(exc)[:800]}")


if __name__ == "__main__":
    only = sys.argv[1] if len(sys.argv) > 1 else None

    def wanted(name: str) -> bool:
        return only is None or only in name

    if wanted("repoTriggers"):
        show(
            "repoTriggers",
            'query { service(id: "%s") { id name repoTriggers { id } } }' % SERVICE,
        )
    if wanted("deployments"):
        show(
            "deployments",
            'query { deployments(first: 5, input: { projectId: "%s" }) { edges { node { id status createdAt meta staticUrl } } } }'
            % PROJECT,
        )
    if wanted("domains"):
        show(
            "domains",
            'query { domains(projectId: "%s", environmentId: "%s", serviceId: "%s") { edges { node { domain } } } }'
            % (PROJECT, ENVIRONMENT, SERVICE),
        )
    if wanted("variables"):
        show(
            "variables-bare",
            'query { variables(projectId: "%s", environmentId: "%s", serviceId: "%s") }'
            % (PROJECT, ENVIRONMENT, SERVICE),
        )
