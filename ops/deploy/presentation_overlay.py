#!/usr/bin/env python3
"""Validate an independent presentation branch and build its tree over a CMS revision."""
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile

spec = importlib.util.spec_from_file_location(
    'auto_release', Path(__file__).with_name('auto-release.py')
)
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


def overlay_tree(application_head, backend, presentation_head, git_args=('git',)):
    """Return the merged tree, or None when there is no presentation delta.

    Use the common branch point as the base. The running CMS must contain that
    base, so a branch cannot depend on CMS code that has yet to ship.
    """
    for sha in (application_head, backend, presentation_head):
        release.require(release.valid_sha(sha), 'Expected full revision SHA')

    def git(*args, env=None):
        return subprocess.check_output([*git_args, *args], env=env)

    bases = git('merge-base', '--all', application_head, presentation_head).splitlines()
    release.require(len(bases) == 1, 'Expected one common branch point')
    base = bases[0].decode('ascii')
    git('merge-base', '--is-ancestor', base, backend)
    entries = git('diff-tree', '-r', '--raw', '--no-commit-id', '--no-renames',
                  '-z', base, presentation_head).split(b'\0')
    if entries == [b'']:
        return None

    paths = []
    for details, path in zip(entries[:-1:2], entries[1:-1:2], strict=True):
        before, after, *_ = details[1:].split()
        release.require(before in (b'000000', b'100644') and after == b'100644',
                        'Presentation lane requires regular files and does not remove files')
        paths.append(path.decode('utf-8'))
    release.require(all(release.presentation_only([path]) for path in paths),
                    'Presentation branch contains files outside the approved scope')

    with tempfile.TemporaryDirectory(prefix='lvd-overlay-') as directory:
        env = dict(os.environ, GIT_INDEX_FILE=str(Path(directory) / 'index'))
        git('read-tree', '-i', '-m', base, backend, presentation_head, env=env)
        release.require(not git('ls-files', '--unmerged', '-z', env=env),
                        'Presentation changes overlap the deployed CMS files')
        return git('write-tree', env=env).strip().decode('ascii')


if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('application_head')
    parser.add_argument('backend')
    parser.add_argument('presentation_head')
    arguments = parser.parse_args()
    tree = overlay_tree(arguments.application_head, arguments.backend, arguments.presentation_head)
    release.require(tree is not None, 'The branch has no independent presentation changes')
    print(tree)
