"""Run UnderCover claims from the command line."""

import sys
from uuid import uuid4

from agent.main import run, run_queue


def main() -> None:
    """Work the queue or the claim named on the command line."""
    arguments = sys.argv[1:]
    if arguments:
        print(run(arguments[0], arguments[1] if len(arguments) > 1 else str(uuid4())))
    else:
        for result in run_queue():
            print(result)


if __name__ == "__main__":
    main()
