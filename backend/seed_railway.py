"""Seed Railway production database with demo reports."""
import requests

BASE = 'https://sadaksathi-production-8abd.up.railway.app/api'

token = requests.post(
    f'{BASE}/auth/login',
    json={'phone': '9800000000', 'password': 'demo1234'},
    timeout=20
).json()['access_token']
headers = {'Authorization': f'Bearer {token}'}

reports = [
    {'title': 'Large pothole near Ratnapark', 'description': 'Deep pothole blocking left lane', 'address': 'Ratnapark, Kathmandu', 'severity': 'high', 'latitude': 27.7041, 'longitude': 85.3145},
    {'title': 'Road crack on New Road', 'description': 'Wide crack across both lanes', 'address': 'New Road, Kathmandu', 'severity': 'medium', 'latitude': 27.7051, 'longitude': 85.3133},
    {'title': 'Pothole near Kalanki', 'description': 'Multiple potholes after monsoon rain', 'address': 'Kalanki, Kathmandu', 'severity': 'high', 'latitude': 27.6939, 'longitude': 85.2802},
    {'title': 'Surface damage Chabahil', 'description': 'Road surface badly worn out', 'address': 'Chabahil, Kathmandu', 'severity': 'medium', 'latitude': 27.7181, 'longitude': 85.3469},
    {'title': 'Minor crack Patan', 'description': 'Small longitudinal cracks near junction', 'address': 'Lagankhel, Patan', 'severity': 'low', 'latitude': 27.6675, 'longitude': 85.3149},
    {'title': 'Waterlogging at Koteshwor', 'description': 'Water collects after rain, dangerous for bikes', 'address': 'Koteshwor, Kathmandu', 'severity': 'medium', 'latitude': 27.6867, 'longitude': 85.3440},
    {'title': 'Damaged road near Bhaktapur', 'description': 'Broken surface near Durbar Square', 'address': 'Bhaktapur Durbar Square', 'severity': 'high', 'latitude': 27.6723, 'longitude': 85.4285},
    {'title': 'Pothole series at Balaju', 'description': 'Multiple potholes near industrial area', 'address': 'Balaju, Kathmandu', 'severity': 'medium', 'latitude': 27.7349, 'longitude': 85.3043},
    {'title': 'Road subsidence in Thamel', 'description': 'Ground under road has subsided near guest houses', 'address': 'Thamel, Kathmandu', 'severity': 'high', 'latitude': 27.7154, 'longitude': 85.3123},
    {'title': 'Broken manhole cover Boudha', 'description': 'Missing manhole cover - very dangerous at night', 'address': 'Boudha, Kathmandu', 'severity': 'high', 'latitude': 27.7215, 'longitude': 85.3620},
]

print(f'Seeding {len(reports)} reports to Railway...')
for rep in reports:
    fd = {k: (None, str(v)) for k, v in rep.items()}
    r = requests.post(f'{BASE}/reports', files=fd, headers=headers, timeout=20)
    mark = 'OK' if r.status_code == 201 else 'FAIL'
    print(f'  [{mark}] {rep["title"]}')

print('Done!')
