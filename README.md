# Owlet
## Browser caching

Static URLs include a content fingerprint in the `v` query parameter. Local
`runserver` caches versioned assets for one year. Public gallery images also
use a one-year immutable cache. Browsers may evict cached entries earlier.

For deployment, run `python manage.py collectstatic` and configure the web
server to serve `STATIC_ROOT`. For Nginx, the following map belongs in the
`http` block and the location in the `server` block. Adjust the filesystem
path for the deployment.

```nginx
map $arg_v $static_cache_control {
    default "public, max-age=31536000, immutable";
    "" "no-cache";
}
```

```nginx
location /static/ {
    alias /path/to/Owlet/staticfiles/;
    add_header Cache-Control $static_cache_control;
}
```

Image URLs use immutable UUIDs. Removing an image cannot immediately revoke
copies already cached by browsers.
