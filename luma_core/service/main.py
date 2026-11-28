"""Run the LUMA execution worker on loopback only."""

import uvicorn


def main() -> None:
    uvicorn.run(
        "luma_core.service.app:app",
        host="127.0.0.1",
        port=8765,
        reload=False,
        access_log=False,
    )


if __name__ == "__main__":
    main()
