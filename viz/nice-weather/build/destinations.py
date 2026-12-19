"""Travel destinations that always make the cut (if a good station is near).

Each entry is "Name|CC" or "Name|CC|ADMIN1". Names match GeoNames' name, ASCII name
or any alternate name inside that country; the most populous match wins.
"""

DESTINATIONS = """
Honolulu|US|HI Kahului|US|HI Hilo|US|HI Anchorage|US|AK Juneau|US|AK Fairbanks|US|AK
Las Vegas|US|NV Orlando|US|FL Miami|US|FL Key West|US|FL Tampa|US|FL New Orleans|US|LA
San Diego|US|CA Los Angeles|US|CA San Francisco|US|CA Palm Springs|US|CA Napa|US|CA
Seattle|US|WA Portland|US|OR Portland|US|ME Denver|US|CO Phoenix|US|AZ Tucson|US|AZ Flagstaff|US|AZ
Boston|US|MA Chicago|US|IL New York City|US|NY Washington|US|DC Nashville|US|TN Austin|US|TX
Savannah|US|GA Charleston|US|SC Asheville|US|NC Santa Fe|US|NM Salt Lake City|US|UT Bozeman|US|MT
Myrtle Beach|US|SC San Antonio|US|TX Atlanta|US|GA Philadelphia|US|PA Minneapolis|US|MN
Vancouver|CA Victoria|CA Montreal|CA Quebec|CA Toronto|CA Halifax|CA St. John's|CA Calgary|CA
Whitehorse|CA Yellowknife|CA Canmore|CA
Cancún|MX Playa del Carmen|MX Tulum|MX Puerto Vallarta|MX Cabo San Lucas|MX Oaxaca|MX
Mexico City|MX Mérida|MX San Miguel de Allende|MX Guadalajara|MX Guanajuato|MX
San Juan|PR Havana|CU Nassau|BS Montego Bay|JM Kingston|JM Santo Domingo|DO Punta Cana|DO
Bridgetown|BB Port of Spain|TT Oranjestad|AW Willemstad|CW Castries|LC Belize City|BZ
Antigua Guatemala|GT Guatemala City|GT San José|CR Liberia|CR Panama City|PA
Cusco|PE Lima|PE Arequipa|PE Quito|EC Cartagena|CO Medellín|CO Bogotá|CO
Rio de Janeiro|BR São Paulo|BR Salvador|BR Florianópolis|BR Foz do Iguaçu|BR Manaus|BR
Buenos Aires|AR Mendoza|AR San Carlos de Bariloche|AR Ushuaia|AR Salta|AR Santiago|CL
Valparaíso|CL Punta Arenas|CL Montevideo|UY La Paz|BO
London|GB Edinburgh|GB Dublin|IE Paris|FR Nice|FR Marseille|FR Bordeaux|FR Lyon|FR
Barcelona|ES Madrid|ES Sevilla|ES Málaga|ES Valencia|ES Palma|ES Lisbon|PT Porto|PT Faro|PT
Funchal|PT Las Palmas de Gran Canaria|ES Santa Cruz de Tenerife|ES Rome|IT Florence|IT
Venice|IT Milan|IT Naples|IT Palermo|IT Cagliari|IT Athens|GR Thessaloniki|GR Heraklion|GR
Rhodes|GR Dubrovnik|HR Split|HR Zagreb|HR Ljubljana|SI Vienna|AT Salzburg|AT Innsbruck|AT
Zürich|CH Geneva|CH Munich|DE Berlin|DE Hamburg|DE Amsterdam|NL Brussels|BE Copenhagen|DK
Stockholm|SE Oslo|NO Bergen|NO Tromsø|NO Helsinki|FI Reykjavík|IS Prague|CZ Budapest|HU
Kraków|PL Warsaw|PL Tallinn|EE Riga|LV Vilnius|LT Istanbul|TR Antalya|TR Izmir|TR
Birkirkara|MT Limassol|CY Paphos|CY Bucharest|RO Sofia|BG Belgrade|RS Tirana|AL Sarajevo|BA
Moscow|RU Saint Petersburg|RU Kyiv|UA Tbilisi|GE Yerevan|AM Baku|AZ Inverness|GB
Marrakesh|MA Fes|MA Casablanca|MA Tangier|MA Agadir|MA Tunis|TN Cairo|EG Luxor|EG Aswan|EG
Hurghada|EG Sharm el-Sheikh|EG Amman|JO Aqaba|JO Jerusalem|IL Tel Aviv|IL Beirut|LB
Dubai|AE Abu Dhabi|AE Doha|QA Muscat|OM Riyadh|SA Jeddah|SA Tehran|IR Isfahan|IR Shiraz|IR
Cape Town|ZA Johannesburg|ZA Durban|ZA Nairobi|KE Mombasa|KE Zanzibar|TZ Arusha|TZ
Dar es Salaam|TZ Kigali|RW Kampala|UG Addis Ababa|ET Accra|GH Dakar|SN Lagos|NG
Windhoek|NA Livingstone|ZM Gaborone|BW Maun|BW Antananarivo|MG Port Louis|MU Victoria|SC
Praia|CV Lusaka|ZM Harare|ZW
New Delhi|IN Mumbai|IN Panaji|IN Jaipur|IN Agra|IN Varanasi|IN Bengaluru|IN Chennai|IN
Kolkata|IN Kochi|IN Udaipur|IN Leh|IN Shimla|IN Darjeeling|IN Kathmandu|NP Pokhara|NP
Colombo|LK Kandy|LK Male|MV Thimphu|BT Dhaka|BD Karachi|PK Lahore|PK Islamabad|PK
Bangkok|TH Chiang Mai|TH Phuket|TH Krabi|TH Hanoi|VN Ho Chi Minh City|VN Da Nang|VN
Hoi An|VN Hue|VN Nha Trang|VN Siem Reap|KH Phnom Penh|KH Luang Prabang|LA Vientiane|LA
Yangon|MM Kuala Lumpur|MY George Town|MY Kota Kinabalu|MY Singapore|SG Jakarta|ID
Denpasar|ID Yogyakarta|ID Manila|PH Cebu City|PH Puerto Princesa|PH Bandar Seri Begawan|BN
Tokyo|JP Kyoto|JP Osaka|JP Sapporo|JP Fukuoka|JP Naha|JP Hiroshima|JP Seoul|KR Busan|KR
Jeju City|KR Beijing|CN Shanghai|CN Xi'an|CN Chengdu|CN Guilin|CN Kunming|CN Lhasa|CN
Hong Kong|HK Macau|MO Taipei|TW Kaohsiung|TW Ulaanbaatar|MN Almaty|KZ Tashkent|UZ Samarkand|UZ
Sydney|AU Melbourne|AU Brisbane|AU Cairns|AU Perth|AU Adelaide|AU Hobart|AU Darwin|AU
Alice Springs|AU Gold Coast|AU Auckland|NZ Wellington|NZ Christchurch|NZ Queenstown|NZ
Rotorua|NZ Nadi|FJ Suva|FJ Papeete|PF Nouméa|NC Apia|WS
"""


def parse():
    import re

    # names contain spaces, so split on the "|CC" pattern instead of on whitespace
    out = []
    for m in re.finditer(r"([^|\n]+?)\|([A-Z]{2})(?:\|([A-Z0-9]{2}))?(?=\s|$)", DESTINATIONS):
        name = m.group(1).strip()
        out.append((name, m.group(2), m.group(3)))
    return out
