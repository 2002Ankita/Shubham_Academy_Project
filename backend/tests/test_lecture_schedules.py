import asyncio
import sys
import unittest
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi import HTTPException
from app.core.database import init_db
from app.core.security import create_access_token
from app.models.user import User
from app.routers.daily_activities import (
    list_lecture_schedules,
    create_lecture_schedule,
    get_lecture_schedule,
    update_lecture_schedule,
    delete_lecture_schedule,
    list_daily_activities,
    create_daily_activity,
    delete_daily_activity,
)
from app.schemas.daily_activity import (
    LectureScheduleCreate,
    LectureScheduleUpdate,
    LectureSlotSchema,
    DailyActivityCreate,
)


class LectureScheduleBackendTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(cls.loop)
        cls.loop.run_until_complete(init_db())

        cls.created_schedule_ids = []
        cls.created_activity_ids = []

        async def _resolve_tokens():
            from app.services.auth_service import ensure_default_users
            await ensure_default_users()
            sa = await User.find_one(User.email == "superadmin@shubham.edu")
            mp = await User.find_one(User.email == "admin@shubham.edu")
            tch = await User.find_one(User.role == "teacher")
            if not tch:
                tch = await User.find_one(User.email == "priya.k@shubham.edu")
            return (
                create_access_token(sa.email),
                create_access_token(mp.email),
                create_access_token(tch.email) if tch else None,
            )

        cls.superadmin_token, cls.mp_admin_token, cls.teacher_token = cls.loop.run_until_complete(_resolve_tokens())

    @classmethod
    def tearDownClass(cls):
        async def _cleanup():
            for sid in cls.created_schedule_ids:
                try:
                    await delete_lecture_schedule(sid, token=cls.superadmin_token)
                except Exception:
                    pass
            for aid in cls.created_activity_ids:
                try:
                    await delete_daily_activity(aid, token=cls.superadmin_token)
                except Exception:
                    pass

        cls.loop.run_until_complete(_cleanup())
        cls.loop.close()

    def run_async(self, coro):
        return self.loop.run_until_complete(coro)

    def test_01_create_reload_edit_delete_schedule_and_lectures(self):
        payload = LectureScheduleCreate(
            title="Test Tarabai Schedule",
            branch="Tarabai Park",
            from_date="2099-01-01",
            to_date="2099-01-07",
            lectures=[
                LectureSlotSchema(
                    lecture_number=1,
                    start_time="08:00",
                    end_time="09:00",
                    lecturer_name="Prof. Test One",
                    subject="Physics",
                ),
                LectureSlotSchema(
                    lecture_number=2,
                    start_time="09:00",
                    end_time="10:00",
                    lecturer_name="Prof. Test Two",
                    subject="Chemistry",
                ),
            ],
        )
        created = self.run_async(create_lecture_schedule(payload, token=self.superadmin_token))
        sid = created.id
        self.created_schedule_ids.append(sid)
        self.assertEqual(created.branch, "Tarabai Park")
        self.assertIsNone(created.shift)
        self.assertEqual(created.from_date, "2099-01-01")
        self.assertEqual(created.to_date, "2099-01-07")
        self.assertEqual(len(created.lectures), 2)

        # Reload from MongoDB
        fetched = self.run_async(get_lecture_schedule(sid, token=self.superadmin_token))
        self.assertEqual(fetched.lectures[1].lecturer_name, "Prof. Test Two")

        # Edit lecture 1
        updated_lectures = [LectureSlotSchema(**l.dict()) for l in fetched.lectures]
        updated_lectures[0].lecturer_name = "Prof. Test One Updated"
        updated_lectures[0].end_time = "08:45"
        updated = self.run_async(
            update_lecture_schedule(
                sid, LectureScheduleUpdate(lectures=updated_lectures), token=self.superadmin_token
            )
        )
        self.assertEqual(updated.lectures[0].lecturer_name, "Prof. Test One Updated")
        self.assertEqual(updated.lectures[0].end_time, "08:45")

        # Delete lecture 2 (keep lecture 1)
        deleted_lec = self.run_async(
            update_lecture_schedule(
                sid, LectureScheduleUpdate(lectures=[updated_lectures[0]]), token=self.superadmin_token
            )
        )
        self.assertEqual(len(deleted_lec.lectures), 1)

    def test_02_mangalvar_peth_morning_and_afternoon_independence(self):
        morning_payload = LectureScheduleCreate(
            title="MP Morning",
            branch="Mangalvar Peth",
            shift="Morning",
            from_date="2099-02-01",
            to_date="2099-02-10",
            lectures=[
                LectureSlotSchema(
                    lecture_number=1,
                    start_time="07:30",
                    end_time="08:30",
                    lecturer_name="Prof. Morning A",
                )
            ],
        )
        m_res = self.run_async(create_lecture_schedule(morning_payload, token=self.mp_admin_token))
        self.created_schedule_ids.append(m_res.id)
        self.assertEqual(m_res.shift, "Morning")

        # Separate Afternoon schedule for the exact same date range
        afternoon_payload = LectureScheduleCreate(
            title="MP Afternoon",
            branch="Mangalvar Peth",
            shift="Afternoon",
            from_date="2099-02-01",
            to_date="2099-02-10",
            lectures=[
                LectureSlotSchema(
                    lecture_number=1,
                    start_time="14:00",
                    end_time="15:00",
                    lecturer_name="Prof. Afternoon B",
                )
            ],
        )
        a_res = self.run_async(create_lecture_schedule(afternoon_payload, token=self.mp_admin_token))
        self.created_schedule_ids.append(a_res.id)
        self.assertEqual(a_res.shift, "Afternoon")

        # Duplicate Morning schedule for overlapping date range -> 409 Conflict
        with self.assertRaises(HTTPException) as ctx:
            self.run_async(create_lecture_schedule(morning_payload, token=self.mp_admin_token))
        self.assertEqual(ctx.exception.status_code, 409)

        # Verify Morning and Afternoon queries remain strictly separated
        m_list = self.run_async(
            list_lecture_schedules(branch="Mangalvar Peth", shift="Morning", token=self.mp_admin_token)
        )
        self.assertTrue(any(s.id == m_res.id for s in m_list))
        self.assertFalse(any(s.id == a_res.id for s in m_list))

    def test_03_validations_and_authorization(self):
        # Invalid date range (from_date > to_date) -> 400
        bad_dates = LectureScheduleCreate(
            branch="Tarabai Park",
            from_date="2099-03-10",
            to_date="2099-03-01",
            lectures=[
                LectureSlotSchema(lecture_number=1, start_time="08:00", end_time="09:00", lecturer_name="Prof. X")
            ],
        )
        with self.assertRaises(HTTPException) as ctx1:
            self.run_async(create_lecture_schedule(bad_dates, token=self.superadmin_token))
        self.assertEqual(ctx1.exception.status_code, 400)

        # Overlapping lecture timings -> 400
        overlap_lectures = LectureScheduleCreate(
            branch="Tarabai Park",
            from_date="2099-04-01",
            to_date="2099-04-05",
            lectures=[
                LectureSlotSchema(lecture_number=1, start_time="08:00", end_time="09:30", lecturer_name="Prof. X"),
                LectureSlotSchema(lecture_number=2, start_time="09:00", end_time="10:00", lecturer_name="Prof. Y"),
            ],
        )
        with self.assertRaises(HTTPException) as ctx2:
            self.run_async(create_lecture_schedule(overlap_lectures, token=self.superadmin_token))
        self.assertEqual(ctx2.exception.status_code, 400)

        # Mangalvar Peth without shift -> 400
        missing_shift = LectureScheduleCreate(
            branch="Mangalvar Peth",
            from_date="2099-04-10",
            to_date="2099-04-12",
            lectures=[
                LectureSlotSchema(lecture_number=1, start_time="08:00", end_time="09:00", lecturer_name="Prof. X")
            ],
        )
        with self.assertRaises(HTTPException) as ctx3:
            self.run_async(create_lecture_schedule(missing_shift, token=self.superadmin_token))
        self.assertEqual(ctx3.exception.status_code, 400)

        # Unauthenticated -> 401
        with self.assertRaises(HTTPException) as ctx4:
            self.run_async(create_lecture_schedule(bad_dates, token=None))
        self.assertEqual(ctx4.exception.status_code, 401)

        # Teacher role -> 403
        if self.teacher_token:
            with self.assertRaises(HTTPException) as ctx5:
                self.run_async(create_lecture_schedule(overlap_lectures, token=self.teacher_token))
            self.assertEqual(ctx5.exception.status_code, 403)

    def test_04_existing_daily_activity_regression(self):
        existing = self.run_async(list_daily_activities(token=self.superadmin_token))
        self.assertIsInstance(existing, list)

        act_payload = DailyActivityCreate(
            branch="Tarabai Park",
            subject="Physics",
            batch="12th pcm tarabai park",
            topic_taught="Regression Test Topic",
            time_slot="10:00 AM - 11:00 AM",
            periods=1,
            hours=1.0,
            target_date="2099-05-01",
            status="Completed",
            teacher_name="Dr. Priya Kulkarni",
        )
        created_act = self.run_async(create_daily_activity(act_payload, token=self.superadmin_token))
        self.created_activity_ids.append(created_act.id)
        del_res = self.run_async(delete_daily_activity(created_act.id, token=self.superadmin_token))
        self.assertEqual(del_res["id"], created_act.id)
        self.created_activity_ids.remove(created_act.id)


if __name__ == "__main__":
    unittest.main(verbosity=2)
