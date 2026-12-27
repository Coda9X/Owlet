from django.apps import AppConfig
from django.db.backends.signals import connection_created


def _configure_sqlite(sender, connection, **kwargs):
    if connection.vendor != "sqlite":
        return
    with connection.cursor() as cursor:
        cursor.execute("PRAGMA foreign_keys = ON;")
        cursor.execute("PRAGMA journal_mode = WAL;")
        cursor.execute("PRAGMA synchronous = NORMAL;")
        cursor.execute("PRAGMA temp_store = MEMORY;")
        cursor.execute("PRAGMA cache_size = -16000;")
        cursor.execute("PRAGMA mmap_size = 67108864;")
        cursor.execute("PRAGMA busy_timeout = 20000;")


class OwletConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "owlet"

    def ready(self):
        connection_created.connect(_configure_sqlite, dispatch_uid="owlet.configure_sqlite")
