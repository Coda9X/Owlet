"""Cache versioned static responses during local development."""
from django.contrib.staticfiles.handlers import StaticFilesHandler
from django.contrib.staticfiles.management.commands.runserver import Command as StaticRunserver
from django.core.management.commands.runserver import Command as BaseRunserver
from django.conf import settings


class CachedStaticFilesHandler(StaticFilesHandler):
    def serve(self, request):
        response = super().serve(request)
        if request.GET.get("v"):
            response["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


class Command(StaticRunserver):
    def get_handler(self, *args, **options):
        handler = BaseRunserver.get_handler(self, *args, **options)
        if options["use_static_handler"] and (settings.DEBUG or options["insecure_serving"]):
            return CachedStaticFilesHandler(handler)
        return handler
