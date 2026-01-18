#!/usr/bin/env python3
"""
Backend API Testing for Kalender-App
Tests all CRUD operations for lecturers, participants, calendars, events, and AI suggestions
"""

import requests
import sys
import json
from datetime import datetime, timedelta
import uuid

class KalenderAPITester:
    def __init__(self, base_url="https://deutsch-coach-5.preview.emergentagent.com"):
        self.base_url = base_url
        self.api_url = f"{base_url}/api"
        self.tests_run = 0
        self.tests_passed = 0
        self.created_ids = {
            'lecturers': [],
            'participants': [],
            'calendars': [],
            'events': []
        }

    def run_test(self, name, method, endpoint, expected_status, data=None, params=None):
        """Run a single API test"""
        url = f"{self.api_url}/{endpoint}"
        headers = {'Content-Type': 'application/json'}

        self.tests_run += 1
        print(f"\n🔍 Testing {name}...")
        print(f"   URL: {method} {url}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, params=params)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=headers)
            elif method == 'DELETE':
                response = requests.delete(url, headers=headers)
            elif method == 'PATCH':
                response = requests.patch(url, json=data, headers=headers)

            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                try:
                    return True, response.json()
                except:
                    return True, {}
            else:
                print(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                try:
                    error_data = response.json()
                    print(f"   Error: {error_data}")
                except:
                    print(f"   Error: {response.text}")
                return False, {}

        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            return False, {}

    def test_root_endpoint(self):
        """Test root API endpoint"""
        return self.run_test("Root API", "GET", "", 200)

    def test_create_lecturer(self):
        """Test creating a lecturer"""
        lecturer_data = {
            "name": "Dr. Test Dozent",
            "color": "#4F46E5",
            "availabilities": [
                {
                    "day_of_week": 0,  # Monday
                    "start_time": "09:00",
                    "end_time": "17:00"
                },
                {
                    "day_of_week": 2,  # Wednesday
                    "start_time": "10:00",
                    "end_time": "16:00"
                }
            ]
        }
        success, response = self.run_test("Create Lecturer", "POST", "lecturers", 200, lecturer_data)
        if success and 'id' in response:
            self.created_ids['lecturers'].append(response['id'])
            return response['id']
        return None

    def test_get_lecturers(self):
        """Test getting all lecturers"""
        return self.run_test("Get Lecturers", "GET", "lecturers", 200)

    def test_get_lecturer_by_id(self, lecturer_id):
        """Test getting a specific lecturer"""
        return self.run_test("Get Lecturer by ID", "GET", f"lecturers/{lecturer_id}", 200)

    def test_update_lecturer(self, lecturer_id):
        """Test updating a lecturer"""
        update_data = {
            "name": "Dr. Updated Dozent",
            "color": "#EC4899",
            "availabilities": [
                {
                    "day_of_week": 1,  # Tuesday
                    "start_time": "08:00",
                    "end_time": "18:00"
                }
            ]
        }
        return self.run_test("Update Lecturer", "PUT", f"lecturers/{lecturer_id}", 200, update_data)

    def test_create_participant(self):
        """Test creating a participant"""
        today = datetime.now()
        start_date = today.strftime('%Y-%m-%d')
        end_date = (today + timedelta(days=90)).strftime('%Y-%m-%d')
        
        participant_data = {
            "name": "Test Teilnehmer",
            "color": "#EC4899",
            "program_start": start_date,
            "program_end": end_date,
            "availabilities": [
                {
                    "day_of_week": 0,  # Monday
                    "start_time": "09:00",
                    "end_time": "15:00"
                },
                {
                    "day_of_week": 2,  # Wednesday
                    "start_time": "10:00",
                    "end_time": "14:00"
                }
            ]
        }
        success, response = self.run_test("Create Participant", "POST", "participants", 200, participant_data)
        if success and 'id' in response:
            self.created_ids['participants'].append(response['id'])
            return response['id']
        return None

    def test_get_participants(self):
        """Test getting all participants"""
        return self.run_test("Get Participants", "GET", "participants", 200)

    def test_create_calendar(self):
        """Test creating a calendar"""
        calendar_data = {
            "name": "Test Kalender",
            "description": "Ein Testkalender für die API",
            "color": "#4F46E5"
        }
        success, response = self.run_test("Create Calendar", "POST", "calendars", 200, calendar_data)
        if success and 'id' in response:
            self.created_ids['calendars'].append(response['id'])
            return response['id']
        return None

    def test_get_calendars(self):
        """Test getting all calendars"""
        return self.run_test("Get Calendars", "GET", "calendars", 200)

    def test_create_event(self, lecturer_id, participant_id, calendar_id=None):
        """Test creating an event"""
        tomorrow = (datetime.now() + timedelta(days=1)).strftime('%Y-%m-%d')
        
        event_data = {
            "title": "Test Einzelcoaching",
            "date": tomorrow,
            "start_time": "10:00",
            "end_time": "11:00",
            "lecturer_id": lecturer_id,
            "participant_id": participant_id
        }
        if calendar_id:
            event_data["calendar_id"] = calendar_id
            
        success, response = self.run_test("Create Event", "POST", "events", 200, event_data)
        if success and 'id' in response:
            self.created_ids['events'].append(response['id'])
            return response['id']
        return None

    def test_get_events(self):
        """Test getting all events"""
        return self.run_test("Get Events", "GET", "events", 200)

    def test_get_events_filtered(self, participant_id):
        """Test getting events filtered by participant"""
        params = {"participant_id": participant_id}
        return self.run_test("Get Events (Filtered)", "GET", "events", 200, params=params)

    def test_update_event(self, event_id, new_lecturer_id):
        """Test updating an event (changing lecturer)"""
        update_data = {
            "lecturer_id": new_lecturer_id,
            "title": "Updated Einzelcoaching"
        }
        return self.run_test("Update Event (Change Lecturer)", "PUT", f"events/{event_id}", 200, update_data)

    def test_ai_suggestions(self, participant_id, lecturer_id):
        """Test AI schedule suggestions"""
        today = datetime.now()
        start_date = (today + timedelta(days=1)).strftime('%Y-%m-%d')
        end_date = (today + timedelta(days=30)).strftime('%Y-%m-%d')
        
        ai_request = {
            "participant_id": participant_id,
            "lecturer_id": lecturer_id,
            "duration_minutes": 60,
            "sessions_count": 3,
            "start_date": start_date,
            "end_date": end_date
        }
        return self.run_test("AI Schedule Suggestions", "POST", "ai/schedule-suggestions", 200, ai_request)

    def test_delete_event(self, event_id):
        """Test deleting an event"""
        return self.run_test("Delete Event", "DELETE", f"events/{event_id}", 200)

    def test_delete_lecturer(self, lecturer_id):
        """Test deleting a lecturer"""
        return self.run_test("Delete Lecturer", "DELETE", f"lecturers/{lecturer_id}", 200)

    def cleanup(self):
        """Clean up created test data"""
        print("\n🧹 Cleaning up test data...")
        
        # Delete events first (they reference lecturers/participants)
        for event_id in self.created_ids['events']:
            try:
                requests.delete(f"{self.api_url}/events/{event_id}")
            except:
                pass
                
        # Delete calendars
        for calendar_id in self.created_ids['calendars']:
            try:
                requests.delete(f"{self.api_url}/calendars/{calendar_id}")
            except:
                pass
                
        # Delete participants
        for participant_id in self.created_ids['participants']:
            try:
                requests.delete(f"{self.api_url}/participants/{participant_id}")
            except:
                pass
                
        # Delete lecturers
        for lecturer_id in self.created_ids['lecturers']:
            try:
                requests.delete(f"{self.api_url}/lecturers/{lecturer_id}")
            except:
                pass

def main():
    print("🚀 Starting Kalender-App Backend API Tests")
    print("=" * 50)
    
    tester = KalenderAPITester()
    
    try:
        # Test basic connectivity
        success, _ = tester.test_root_endpoint()
        if not success:
            print("❌ Cannot connect to API. Stopping tests.")
            return 1

        # Test lecturer operations
        lecturer_id = tester.test_create_lecturer()
        if not lecturer_id:
            print("❌ Failed to create lecturer. Stopping tests.")
            return 1

        tester.test_get_lecturers()
        tester.test_get_lecturer_by_id(lecturer_id)
        tester.test_update_lecturer(lecturer_id)

        # Create second lecturer for testing lecturer exchange
        lecturer_data_2 = {
            "name": "Dr. Zweiter Dozent",
            "color": "#22C55E",
            "availabilities": [
                {
                    "day_of_week": 1,  # Tuesday
                    "start_time": "09:00",
                    "end_time": "17:00"
                }
            ]
        }
        success, response = tester.run_test("Create Second Lecturer", "POST", "lecturers", 200, lecturer_data_2)
        lecturer_id_2 = response.get('id') if success else None
        if lecturer_id_2:
            tester.created_ids['lecturers'].append(lecturer_id_2)

        # Test participant operations
        participant_id = tester.test_create_participant()
        if not participant_id:
            print("❌ Failed to create participant. Stopping tests.")
            return 1

        tester.test_get_participants()

        # Test calendar operations
        calendar_id = tester.test_create_calendar()
        tester.test_get_calendars()

        # Test event operations
        if lecturer_id and participant_id:
            event_id = tester.test_create_event(lecturer_id, participant_id, calendar_id)
            if event_id:
                tester.test_get_events()
                tester.test_get_events_filtered(participant_id)
                
                # Test lecturer exchange if we have a second lecturer
                if lecturer_id_2:
                    tester.test_update_event(event_id, lecturer_id_2)
                
                # Test AI suggestions
                tester.test_ai_suggestions(participant_id, lecturer_id)
                
                # Test event deletion
                tester.test_delete_event(event_id)

        # Print results
        print("\n" + "=" * 50)
        print(f"📊 Test Results: {tester.tests_passed}/{tester.tests_run} passed")
        
        if tester.tests_passed == tester.tests_run:
            print("🎉 All tests passed!")
            return 0
        else:
            print(f"⚠️  {tester.tests_run - tester.tests_passed} tests failed")
            return 1
            
    except KeyboardInterrupt:
        print("\n⏹️  Tests interrupted by user")
        return 1
    except Exception as e:
        print(f"\n💥 Unexpected error: {e}")
        return 1
    finally:
        tester.cleanup()

if __name__ == "__main__":
    sys.exit(main())