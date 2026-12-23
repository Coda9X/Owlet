
import django.core.validators
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('owlet', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name='userprofile',
            name='profile_phone_format',
        ),
        migrations.AddField(
            model_name='userprofile',
            name='verification',
            field=models.CharField(choices=[('verified', 'Verified'), ('pending', 'Pending'), ('rejected', 'Rejected'), ('unverified', 'Unverified')], default='unverified', max_length=10),
        ),
        migrations.AlterField(
            model_name='userprofile',
            name='phone',
            field=models.CharField(blank=True, max_length=11, validators=[django.core.validators.RegexValidator('\\A09[0-9]{9}\\Z', 'Phone must contain 11 digits beginning with 09.')]),
        ),
        migrations.AddConstraint(
            model_name='userprofile',
            constraint=models.CheckConstraint(condition=models.Q(('phone', ''), ('phone__regex', '^09[0-9]{9}$'), _connector='OR'), name='profile_phone_format'),
        ),
        migrations.AddConstraint(
            model_name='userprofile',
            constraint=models.CheckConstraint(condition=models.Q(('verification__in', ['verified', 'pending', 'rejected', 'unverified'])), name='profile_verification_valid'),
        ),
    ]
