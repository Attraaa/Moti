"""Windows executable entry point. Moti passes the folder for writable caches (front/electron/main.ts)."""
import multiprocessing


if __name__ == "__main__":
    multiprocessing.freeze_support()

    from keylog.service import main

    raise SystemExit(main())
