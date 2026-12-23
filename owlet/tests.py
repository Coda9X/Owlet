import json

from django.contrib.auth import get_user_model
from django.test import Client, TestCase


class PanelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = get_user_model().objects.create_superuser("tester", password="test-password")

    def send(self, url, method, data=None, client=None):
        return getattr(client or self.client, method)(url, json.dumps(data or {}), content_type="application/json")

    def test_shell_and_retired_paths(self):
        for url in ("/panel/", "/panel/login/", "/panel/users/", "/panel/users/add/", "/panel/users/1/change/"):
            with self.subTest(url=url):
                self.assertContains(self.client.get(url), 'id="app"')
        for url in ("/admin/", "/panel/auth/user/", "/panel/auth/group/add/", "/panel/groups/", "/login/"):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 404)

    def test_authentication(self):
        self.assertIsNone(self.client.get("/panel/api/session/").json()["user"])
        self.assertEqual(self.client.get("/panel/api/users/").status_code, 401)
        self.assertEqual(self.send("/panel/api/session/", "post", {"username": "tester", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.send("/panel/api/session/", "post", {"username": "tester", "password": "test-password"}).status_code, 200)
        self.assertEqual(self.client.get("/panel/api/users/").status_code, 200)
        self.assertEqual(self.send("/panel/api/session/", "delete").status_code, 200)
        self.assertIsNone(self.client.get("/panel/api/session/").json()["user"])

    def test_csrf(self):
        client = Client(enforce_csrf_checks=True)
        client.get("/panel/")
        data = {"username": "tester", "password": "test-password"}
        self.assertEqual(self.send("/panel/api/session/", "post", data, client).status_code, 403)
        token = client.cookies["csrftoken"].value
        response = client.post("/panel/api/session/", json.dumps(data), content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(client.delete("/panel/api/session/").status_code, 403)

    def test_user_management(self):
        self.client.force_login(self.admin)
        response = self.send("/panel/api/users/", "post", {"username": "newuser", "password": "Long-unique-password-954"})
        self.assertEqual(response.status_code, 201)
        pk = response.json()["user"]["id"]
        url = f"/panel/api/users/{pk}/"
        self.assertEqual(self.send(url, "patch", {"first_name": "Test"}).status_code, 200)
        self.assertEqual(self.client.get(url).json()["user"]["first_name"], "Test")
        self.assertEqual(self.send(url + "password/", "post", {"password": "Another-unique-password-954"}).status_code, 200)
        self.assertEqual(len(self.client.get(url + "history/").json()["entries"]), 3)
        self.assertEqual(self.send(url, "delete").status_code, 200)
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_nonstaff_and_group_permissions(self):
        from django.contrib.auth.models import Group, Permission
        user = get_user_model().objects.create_user("regular", password="test-password")
        group = Group.objects.create(name="legacy")
        group.permissions.add(Permission.objects.get(codename="add_group"))
        user.groups.add(group)
        self.assertFalse(user.has_perm("auth.add_group"))
        self.client.force_login(user)
        self.assertEqual(self.client.get("/panel/api/users/").status_code, 403)
        self.assertIsNone(self.client.get("/panel/api/session/").json()["user"])

    def test_password_change(self):
        self.client.force_login(self.admin)
        response = self.send("/panel/api/password/", "post", {"old_password": "test-password", "password": "New-unique-password-954"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/panel/api/users/").status_code, 200)

    def test_dashboard_and_search(self):
        self.client.force_login(self.admin)
        get_user_model().objects.create_user("search-target", is_active=False)
        response = self.client.get("/panel/api/dashboard/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["daily"]), 7)
        response = self.client.get("/panel/api/users/", {"search": "search-target", "status": "inactive"})
        self.assertEqual(len(response.json()["users"]), 1)
        self.assertEqual(response.json()["users"][0]["username"], "search-target")

    def test_phone_email_and_unique_username(self):
        self.client.force_login(self.admin)
        url = "/panel/api/users/"
        data = {"username": "contact-user", "password": "Long-unique-password-954",
                "phone": "09016651071", "email": "contact@example.com"}
        response = self.send(url, "post", data)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["user"]["phone"], data["phone"])
        self.assertEqual(self.send(url, "post", data).status_code, 400)
        detail = url + str(response.json()["user"]["id"]) + "/"
        for phone in ("09123", "0901665107x", "۰۹۰۱۶۶۵۱۰۷۱", " 09016651071", "+989016651071"):
            with self.subTest(phone=phone):
                self.assertEqual(self.send(detail, "patch", {"phone": phone}).status_code, 400)
        self.assertEqual(self.send(detail, "patch", {"email": "invalid-email"}).status_code, 400)

    def test_duplicate_contacts_are_reported_by_field(self):
        self.client.force_login(self.admin)
        url = "/panel/api/users/"
        data = {"username": "contact", "password": "Long-unique-password-954",
                "phone": "09123456789", "email": "contact@example.com"}
        created = self.send(url, "post", data)
        self.assertEqual(created.status_code, 201)
        detail = url + str(created.json()["user"]["id"]) + "/"
        self.assertEqual(self.send(detail, "patch", {"phone": data["phone"], "email": data["email"]}).status_code, 200)
        duplicate = self.send(url, "post", {**data, "username": "CONTACT", "email": "CONTACT@example.com"})
        self.assertEqual(duplicate.status_code, 400)
        self.assertEqual(duplicate.json()["error"], {
            "username": ["این نام کاربری تکراری است."],
            "email": ["این ایمیل تکراری است."],
            "phone": ["این شماره تلفن تکراری است."],
        })
        missing = self.send(url, "post", {})
        self.assertEqual(set(missing.json()["error"]), {"username", "password"})
        for field in ("role", "verification"):
            response = self.send(url, "post", {**data, "username": "other", "phone": "", "email": "", field: None})
            self.assertIn(field, response.json()["error"])

    def test_twenty_per_page(self):
        self.client.force_login(self.admin)
        get_user_model().objects.bulk_create([get_user_model()(username=f"sample{i}") for i in range(25)])
        first = self.client.get("/panel/api/users/").json()
        second = self.client.get("/panel/api/users/", {"page": 2}).json()
        self.assertEqual(len(first["users"]), 20)
        self.assertEqual(first["page_size"], 20)
        self.assertEqual(len(second["users"]), 6)
        self.assertTrue(first["more"])
        self.assertFalse(second["more"])
        third = self.client.get("/panel/api/users/", {"page": 3}).json()
        self.assertEqual(len(third["users"]), 0)
        self.assertFalse(third["more"])
        self.assertFalse({u["id"] for u in first["users"]} & {u["id"] for u in second["users"]})

    def test_contact_filters(self):
        from .models import UserProfile
        self.client.force_login(self.admin)
        user = get_user_model().objects.create_user("phone-user", email="phone@example.com")
        UserProfile.objects.create(user=user, phone="09016651071")
        get_user_model().objects.create_user("email-only", email="email@example.com")
        url = "/panel/api/users/"
        def names(**filters):
            return {item["username"] for item in self.client.get(url, filters).json()["users"]}
        self.assertEqual(names(phone="hasPhone"), {"phone-user"})
        self.assertEqual(names(phone="noPhone", email="hasEmail"), {"email-only"})
        self.assertEqual(names(phone="noPhone", email="noEmail"), {"tester"})
        self.assertEqual(names(phone="hasPhone", email="noEmail"), set())

    def test_verification_and_notifications(self):
        self.client.force_login(self.admin)
        url = "/panel/api/users/"
        response = self.send(url, "post", {"username": "pending-user", "password": "Long-unique-password-954", "verification": "pending"})
        self.assertEqual(response.status_code, 201)
        user = response.json()["user"]
        self.assertEqual(user["verification"], "pending")
        filtered = self.client.get(url, {"verification": "pending"}).json()["users"]
        self.assertEqual([item["id"] for item in filtered], [user["id"]])
        self.assertEqual(self.send(f"{url}{user['id']}/", "patch", {"verification": "invalid"}).status_code, 400)
        notifications = "/panel/api/notifications/"
        self.assertGreater(self.client.get(notifications).json()["unread"], 0)
        self.assertEqual(self.send(notifications, "post", {}).status_code, 200)
        self.assertEqual(self.client.get(notifications).json()["unread"], 0)

    def test_search_full_name_and_local_phone(self):
        from .models import UserProfile
        self.client.force_login(self.admin)
        user = get_user_model().objects.create_user("uniquehandle", first_name="مهدی", last_name="کریمی", email="mehdi@example.com")
        UserProfile.objects.create(user=user, phone="09016651071")
        for search in ("uniquehandle", "مهدی کریمی", "کریمی", "mehdi@example.com", "۰۹۰۱ ۶۶۵ ۱۰۷۱", "09016651071"):
            with self.subTest(search=search):
                results = self.client.get("/panel/api/users/", {"search": search}).json()["users"]
                self.assertEqual([item["id"] for item in results], [user.pk])

    def test_last_admin_cannot_be_deleted(self):
        self.client.force_login(self.admin)
        url = f"/panel/api/users/{self.admin.pk}/"
        response = self.send(url, "delete")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["error"], "این کاربر قابل حذف نیست.")
        self.assertTrue(get_user_model().objects.filter(pk=self.admin.pk).exists())

    def test_other_admin_can_be_deleted(self):
        self.client.force_login(self.admin)
        other = get_user_model().objects.create_superuser("other-admin", password="test-password")
        response = self.send(f"/panel/api/users/{other.pk}/", "delete")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(get_user_model().objects.filter(pk=other.pk).exists())

    def test_dev_role_and_full_access(self):
        from .models import Role
        self.client.force_login(self.admin)
        dev = Role.objects.get(code="dev")
        self.assertEqual(dev.level, 10)
        self.assertTrue(dev.full_access)
        self.assertTrue(self.admin.has_perm("any.future_permission"))
        session = self.client.get("/panel/api/session/").json()["user"]
        self.assertEqual(session["role"], "dev")
        self.assertTrue(session["full_access"])
        response = self.send("/panel/api/users/", "post", {
            "username": "shop", "password": "Long-unique-password-954", "role": "store_manager"
        })
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["user"]["role"], "store_manager")
        self.assertFalse(response.json()["user"]["full_access"])
        self.assertFalse(Role.objects.get(code="store_manager").permissions.exists())

    def test_last_dev_cannot_be_demoted(self):
        self.client.force_login(self.admin)
        response = self.send(f"/panel/api/users/{self.admin.pk}/", "patch", {"role": "admin"})
        self.assertEqual(response.status_code, 409)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_superuser)

    def test_password_strength_is_enforced(self):
        self.client.force_login(self.admin)
        url = "/panel/api/users/"
        weak = self.send(url, "post", {"username": "weakuser", "password": "short123"})
        self.assertEqual(weak.status_code, 400)
        strong = self.send(url, "post", {"username": "stronguser", "password": "Strong!Password42"})
        self.assertEqual(strong.status_code, 201)
        pk = strong.json()["user"]["id"]
        reset = self.send(f"{url}{pk}/password/", "post", {"password": "short123"})
        self.assertEqual(reset.status_code, 400)
