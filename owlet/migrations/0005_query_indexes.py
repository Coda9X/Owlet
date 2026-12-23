from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("owlet", "0004_seed_roles")]

    operations = [
        migrations.RunSQL(
            "CREATE INDEX owlet_user_joined_idx ON auth_user (date_joined DESC, id DESC)",
            "DROP INDEX owlet_user_joined_idx",
        ),
        migrations.RunSQL(
            "CREATE INDEX owlet_user_email_ci_idx ON auth_user (email COLLATE NOCASE)",
            "DROP INDEX owlet_user_email_ci_idx",
        ),
        migrations.RunSQL(
            "CREATE INDEX owlet_user_name_ci_idx ON auth_user (username COLLATE NOCASE)",
            "DROP INDEX owlet_user_name_ci_idx",
        ),
        migrations.RunSQL(
            "CREATE INDEX owlet_profile_phone_idx ON owlet_userprofile (phone)",
            "DROP INDEX owlet_profile_phone_idx",
        ),
        migrations.RunSQL(
            "CREATE INDEX owlet_log_history_idx ON django_admin_log (content_type_id, object_id, action_time DESC)",
            "DROP INDEX owlet_log_history_idx",
        ),
        migrations.RunSQL(
            "CREATE INDEX owlet_log_notifications_idx ON django_admin_log (content_type_id, id DESC)",
            "DROP INDEX owlet_log_notifications_idx",
        ),
    ]
