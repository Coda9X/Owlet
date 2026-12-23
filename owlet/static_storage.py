"""Version static URLs by file contents, including during development."""
import hashlib
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlencode

from django.contrib.staticfiles import finders
from django.contrib.staticfiles.storage import StaticFilesStorage


@lru_cache(maxsize=2048)
def fingerprint(path, modified, size):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()[:16]


class VersionedStaticStorage(StaticFilesStorage):
    def url(self, name):
        url = super().url(name)
        path = finders.find(name)
        if not path:
            return url
        stat = Path(path).stat()
        version = fingerprint(path, stat.st_mtime_ns, stat.st_size)
        return url + ('&' if '?' in url else '?') + urlencode({'v': version})
