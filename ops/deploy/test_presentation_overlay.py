import importlib.util
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    'overlay', Path(__file__).with_name('presentation_overlay.py')
)
overlay = importlib.util.module_from_spec(spec)
spec.loader.exec_module(overlay)


class PresentationOverlayTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.git_args = ('git', '-C', str(self.directory))
        self.git('init', '-q')
        self.git('config', 'user.name', 'Release Test')
        self.git('config', 'user.email', 'release@example.invalid')
        self.files = {
            'apps/cms/public/live.css': b'old css',
            'apps/cms/public/media/benefits/clarity.webp': b'old image',
            'apps/cms/public/content/home.json': b'{}',
        }
        self.base = self.commit(self.files)

    def git(self, *args):
        return subprocess.check_output([*self.git_args, *args]).strip()

    def commit(self, files):
        for name, contents in files.items():
            path = self.directory / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(contents)
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture')
        return self.git('rev-parse', 'HEAD').decode()

    def tree(self, application, backend, presentation):
        return overlay.overlay_tree(application, backend, presentation, self.git_args)

    def test_keeps_pending_cms_out_of_css_image_and_copy_release(self):
        application = self.commit({'apps/cms/src/application.ts': b'pending app'})
        self.git('checkout', '-q', '--detach', self.base)
        changes = {path: b'new ' + contents for path, contents in self.files.items()}
        presentation = self.commit(changes)

        mirror = self.directory.parent / (self.directory.name + '-mirror.git')
        subprocess.run(['git', 'clone', '--quiet', '--mirror', str(self.directory), str(mirror)], check=True)
        self.addCleanup(shutil.rmtree, mirror)
        tree = overlay.overlay_tree(application, self.base, presentation, ('git', '--git-dir', str(mirror)))
        for path, contents in changes.items():
            self.assertEqual(self.git('show', f'{tree}:{path}'), contents)
        self.assertNotIn(b'application.ts', self.git('ls-tree', '-r', tree))

        tree = self.tree(application, application, presentation)
        self.assertEqual(self.git('show', f'{tree}:apps/cms/src/application.ts'), b'pending app')
        for path, contents in changes.items():
            self.assertEqual(self.git('show', f'{tree}:{path}'), contents)

    def test_rejects_runtime_changes_in_presentation_branch(self):
        presentation = self.commit({'apps/cms/src/application.ts': b'wrong lane'})
        with self.assertRaisesRegex(overlay.release.ReleaseError, 'approved scope'):
            self.tree(self.base, self.base, presentation)

    def test_rejects_conflicting_independent_edit(self):
        application = self.commit({'apps/cms/public/live.css': b'cms css'})
        self.git('checkout', '-q', '--detach', self.base)
        presentation = self.commit({'apps/cms/public/live.css': b'presentation css'})
        with self.assertRaisesRegex(overlay.release.ReleaseError, 'overlap'):
            self.tree(application, application, presentation)
