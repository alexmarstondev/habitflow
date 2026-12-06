"""Entry point for the desktop-bundled backend (built with PyInstaller).

The packaged Electron app starts this executable with HABITFLOW_DATA_DIR
pointing at the user's data folder and PORT set to a free local port, so the
whole product runs offline without a separately installed Python.
"""

import os
import sys
from pathlib import Path

# When frozen, the bundled data files live next to the entry module inside the
# PyInstaller extraction dir. Point the bootstrap seed and the food catalogue
# at them before the backend imports its stores.
if getattr(sys, "frozen", False):
    bundle = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    os.environ.setdefault(
        "HABITFLOW_SEED_FILE",
        str(bundle / "backend" / "seed" / "habitflow_data.json"),
    )
    # backend/services/nutrition.py resolves data/foods_seed.json relative to
    # its own module file, so the catalogue is bundled at that exact path.

from backend.production import main

if __name__ == "__main__":
    main()
