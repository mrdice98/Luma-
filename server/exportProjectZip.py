import os
import sys
import zipfile

def make_project_zip(out_path: str):
    exclude_dirs = {'node_modules', '.git', 'dist', '.cache', '__pycache__'}
    exclude_files = {'.DS_Store'}
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))

    with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(root_dir):
            dirs[:] = [d for d in dirs if d not in exclude_dirs]
            for f in files:
                if f not in exclude_files and not f.endswith('.pyc'):
                    fp = os.path.join(root, f)
                    rel = os.path.relpath(fp, root_dir)
                    zf.write(fp, rel)

if __name__ == '__main__':
    target = sys.argv[1] if len(sys.argv) > 1 else '/tmp/luma-trading-agent.zip'
    make_project_zip(target)
    print(f"OK:{os.path.getsize(target)}")
