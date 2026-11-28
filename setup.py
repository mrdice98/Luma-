from setuptools import setup, find_packages

setup(
    name="luma-agent",
    version="0.2.0",
    packages=find_packages(),
    install_requires=[
        "typer>=0.9.0",
        "rich>=13.0.0",
        "prompt_toolkit>=3.0.0",
        "pydantic>=2.0.0",
        "fastapi>=0.110.0",
        "uvicorn>=0.27.0",
    ],
    entry_points={
        "console_scripts": [
            "luma=luma_core.cli.main:app",
            "luma-agent-service=luma_core.service.main:main",
        ],
    },
)
