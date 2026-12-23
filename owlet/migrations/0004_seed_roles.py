from django.db import migrations


def seed_roles(apps, schema_editor):
    Role = apps.get_model("owlet", "Role")
    Profile = apps.get_model("owlet", "UserProfile")
    User = apps.get_model("auth", "User")
    roles = {}
    for code in ("dev", "store_manager", "admin", "customer", "user"):
        roles[code], _ = Role.objects.get_or_create(code=code, defaults={"level": 10 if code == "dev" else None})
    for user in User.objects.all().iterator():
        code = "dev" if user.is_superuser else "admin" if user.is_staff else "user"
        Profile.objects.update_or_create(user_id=user.pk, defaults={"role_id": roles[code].pk})


class Migration(migrations.Migration):
    dependencies = [("owlet", "0003_role_userprofile_role")]
    operations = [migrations.RunPython(seed_roles, migrations.RunPython.noop)]
