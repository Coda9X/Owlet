from django.contrib.auth.backends import ModelBackend
from django.contrib.auth.models import Permission


class UserBackend(ModelBackend):
    def get_group_permissions(self, user_obj, obj=None):
        if not user_obj.is_active or obj is not None or user_obj.is_superuser:
            return set()
        return {f"{app}.{code}" for app, code in Permission.objects.filter(
            owlet_roles__profiles__user_id=user_obj.pk
        ).values_list("content_type__app_label", "codename")}
