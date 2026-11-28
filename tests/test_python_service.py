"""Loopback worker API tests; sandbox execution runs only when Docker is available."""

import os
import tempfile
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from luma_core.service.app import app


class TestPythonWorkerService(unittest.TestCase):
    def test_auth_idempotency_and_job_lifecycle(self):
        with tempfile.TemporaryDirectory() as directory:
            env = {
                "LUMA_AGENT_SERVICE_TOKEN": "unit-test-service-token",
                "LUMA_AGENT_SERVICE_DB": os.path.join(directory, "jobs.db"),
                "LUMA_WORKSPACE": directory,
            }
            with patch.dict(os.environ, env, clear=False), TestClient(app) as client:
                health = client.get("/health")
                self.assertEqual(health.status_code, 200)
                self.assertFalse(health.json()["hostPythonExecution"])

                payload = {
                    "user_id": "test-user",
                    "approved": True,
                    "parent_task_id": "express-task-1",
                    "idempotency_key": "worker-job-0001",
                    "kind": "python",
                    "code": "print('isolated-worker-test')",
                    "timeout_seconds": 5,
                }
                headers = {"X-Luma-Service-Token": env["LUMA_AGENT_SERVICE_TOKEN"]}
                denied = client.post("/jobs", json={**payload, "approved": False}, headers=headers)
                self.assertEqual(denied.status_code, 422)

                created = client.post("/jobs", json=payload, headers=headers)
                self.assertEqual(created.status_code, 200, created.text)
                job_id = created.json()["job"]["id"]

                duplicate = client.post("/jobs", json=payload, headers=headers)
                self.assertEqual(duplicate.status_code, 200)
                self.assertEqual(duplicate.json()["job"]["id"], job_id)
                self.assertTrue(duplicate.json()["reused"])

                mismatch = client.post(
                    "/jobs",
                    json={**payload, "code": "print('different payload')"},
                    headers=headers,
                )
                self.assertEqual(mismatch.status_code, 409)

                job = None
                for _ in range(100):
                    response = client.get(f"/jobs/{job_id}", params={"user_id": "test-user"}, headers=headers)
                    self.assertEqual(response.status_code, 200)
                    job = response.json()["job"]
                    if job["status"] in {"completed", "failed", "cancelled"}:
                        break
                    time.sleep(0.05)

                self.assertIsNotNone(job)
                self.assertIn(job["status"], {"completed", "failed"})
                self.assertTrue(job["events"])
                if job["status"] == "failed":
                    self.assertRegex(job["error"].lower(), r"docker|sandbox image")
                else:
                    self.assertIn("isolated-worker-test", job["result"]["output"])

                wrong_owner = client.get(
                    f"/jobs/{job_id}", params={"user_id": "other-user"}, headers=headers
                )
                self.assertEqual(wrong_owner.status_code, 404)

    def test_mutating_endpoints_require_the_shared_service_secret(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(
            os.environ,
            {
                "LUMA_AGENT_SERVICE_TOKEN": "unit-test-service-token",
                "LUMA_AGENT_SERVICE_DB": os.path.join(directory, "jobs.db"),
            },
            clear=False,
        ), TestClient(app) as client:
            response = client.post(
                "/jobs",
                json={
                    "user_id": "test-user",
                    "approved": True,
                    "idempotency_key": "worker-job-0002",
                    "kind": "python",
                    "code": "print('no')",
                },
            )
            self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
