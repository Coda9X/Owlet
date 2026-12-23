
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('auth', '0012_alter_user_first_name_max_length'),
        ('owlet', '0002_remove_userprofile_profile_phone_format_and_more'),
    ]

    operations = [
        migrations.CreateModel(
            name='Role',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('code', models.CharField(choices=[('dev', 'Dev'), ('store_manager', 'مدیر فروشگاه'), ('admin', 'ادمین'), ('customer', 'مشتری'), ('user', 'کاربر')], max_length=20, unique=True)),
                ('level', models.PositiveSmallIntegerField(blank=True, null=True)),
                ('permissions', models.ManyToManyField(blank=True, related_name='owlet_roles', to='auth.permission')),
            ],
        ),
        migrations.AddField(
            model_name='userprofile',
            name='role',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name='profiles', to='owlet.role'),
        ),
    ]
