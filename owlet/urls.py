from django.urls import path, re_path

from . import panel, media_views, media_uploads

urlpatterns = [
    path("panel/api/media/", media_views.media_list),
    path("panel/api/media/upload/", media_uploads.upload_chunk),
    path("panel/api/media/settings/", media_views.media_settings),
    path("panel/api/media/<uuid:pk>/", media_views.media_detail),
    path("media/content/<uuid:pk>/<slug:variant>/", media_views.media_content, name="media-content"),
    path("panel/settings/operations/", panel.shell),
    path("panel/gallery/", panel.shell),
    path("panel/users", panel.shell),
    path("panel/api/notifications/", panel.notifications),
    path("panel/api/dashboard/", panel.dashboard),
    path("panel/api/session/", panel.session),
    path("panel/api/password/", panel.own_password),
    path("panel/api/users/", panel.users),
    path("panel/api/users/<int:pk>/", panel.user_detail),
    path("panel/api/users/<int:pk>/password/", panel.user_password),
    path("panel/api/users/<int:pk>/history/", panel.user_history),
    re_path(r"^panel/(?:login/|logout/|password_change/(?:done/)?|users/(?:add/|roles/|\d+/(?:change/|delete/|history/|password/))?)?$", panel.shell),
]

