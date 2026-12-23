import re
import string

from django.core.exceptions import ValidationError


class StrongPasswordValidator:
    def validate(self, password, user=None):
        if (len(password) < 16 or not re.search(r"[a-z]", password)
                or not re.search(r"[A-Z]", password) or not re.search(r"[0-9]", password)
                or not any(char in string.punctuation for char in password)):
            raise ValidationError(self.get_help_text(), code="weak_password")

    def get_help_text(self):
        return "رمز باید حداقل ۱۶ نویسه و شامل هر چهار گروه از حروف کوچک، بزرگ، عدد و نشانه باشد."
