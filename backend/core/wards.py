"""Allowed municipalities and ward validation for Explore posts."""

MUNICIPALITY_WARDS: dict[str, int] = {
    "Kathmandu": 32,
    "Lalitpur": 29,
    "Bhaktapur": 10,
    "Budhanilkantha": 13,
    "Chandragiri": 15,
    "Changunarayan": 9,
    "Dakshinkali": 9,
    "Godawari": 14,
    "Gokarneshwar": 9,
    "Kageshwori Manohara": 9,
    "Kirtipur": 10,
    "Madhyapur Thimi": 9,
    "Mahalaxmi": 10,
    "Nagarjun": 10,
    "Shankharapur": 9,
    "Suryabinayak": 10,
    "Tarakeshwar": 11,
    "Tokha": 11,
}


def is_valid_ward(municipality: str, ward: int) -> bool:
    """Return True if municipality (after trimming) is in the allowed list
    and ward is between 1 and that municipality's max count inclusive."""
    name = municipality.strip()
    if name not in MUNICIPALITY_WARDS:
        return False
    return 1 <= ward <= MUNICIPALITY_WARDS[name]
