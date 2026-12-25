#!/usr/bin/env python3
"""CityMETER · Temple — the demo's data, built from the research master and the family's area frames.

    python3 -I scripts/build-data.py --master <xlsx export of the research master> --master-sha256 <receipt> \
        --name-points <xlsx of the register's tabs 25–27> --name-points-sha256 <receipt> \
        --grounds <outlines of the grounds, one JSON object a line> --grounds-sha256 <receipt> \
        --sample-verdicts same_place=N,name_in_area=N,wrong_place=N,undecided=N --sample-checked-on YYYY-MM-DD \
        --subdistricts <CityMETER · Administrative Area checkout> --subdistricts-commit <commit> \
        --grocery <montri-th/grocery at the pinned commit> --hospital <montri-th/hospital at its pinned commit> \
        --read-on YYYY-MM-DD [--built-on YYYY-MM-DD] [--tab-cache <dir>] [--out data]

The master (CityMETER Temple Thailand — Research Master, registry research.TH.temple) stays outside the repository.
Only minimal facts are published: the name, the group of the place as the register labels it, the kind of listing,
the province, district and subdistrict as the master states them, the status as the master states it, a reference
point the master records, and the source link. Never published: reported clergy or adherent counts, addresses, any
person's name, notes, telephone numbers.

What the master says about its own rows, and how the builder reads it (every vocabulary is an explicit list below; a
value that is not in a list stops the build):

  unit      one `record_id` of the tab 01_PLACES = one listing of a place of worship in a register or a directory.
            The master accepts no row as a verified physical site yet (`identity_status`, `count_role`), so the page
            counts listings and never calls one open.
  shown     every row of 01_PLACES, at the owner's request: the rows that pass the count rule and the rows that
            wait for a check alike, each with its status and the reason. A row without a province cannot be placed
            in an area: it stays in the national list with the label “province not stated”.
  counted   the count rule: `layer` in COUNTED_LAYERS, `record_grain` in COUNTED_GRAINS, a primary observation the
            master does not flag as overlapping another source (NOT_ADDITIVE), and a province. Every other row
            waits, with the first reason that applies (STATUS).
  totals    an area total, the map's colours and the first finding use every listing with a province except the
            rows that would count a place twice: rows the master flags as not additive, cancelled duplicates, and a
            notice-only row that the master's review tab says resembles a listing which is itself in the totals.
  point     drawn only where the row's province says it is (BORDER_TOLERANCE_DEG at a border), always a reference
            point of the place, never an entrance. Two classes:
            selected    the point the master selected for the row (POINT_STATUS, POINT_KINDS);
            unselected  a candidate the master records for the row and has not checked (09_SPATIAL_LINKS: its own
                        pair of record_id and geometry_id, found by an exact name), drawn with the cue “position not
                        verified” only when the pair is not marked as an administrative conflict, the geometry's
                        reference point (07_BOUNDARIES, 08_BUILDINGS) lies in the row's province and, where the
                        master states a district the page can place, in that district, the geometry's religion tag
                        does not name another religion, the row has exactly one such candidate and the geometry is
                        the candidate of exactly one row of that province. Everything else is counted in the report
                        and not drawn.
            by name     (0.2.0) a place of the same name on OpenStreetMap, from the register's tab
                        25_OSM_NAME_POINTS, for a row that has no point of the two classes above: drawn with the
                        same cue “position not verified” when the tab marks the row for the web (NAME_USE) and
                        the same guards hold (the row's province, its district where the page can place it, a
                        religion tag that does not name another religion, an element no other row is drawn on).
                        A row that already has a point keeps it: the tab moves nothing, and the distance between
                        the two points is reported as a check of the method. These points are found by a name
                        and an area; nobody has checked them place by place, and they are never called verified.
  grounds   the outline of the place's grounds as OpenStreetMap maps it (tab 25 `grounds_osm_ref`, the outlines
            file), for a row whose match the page uses: published in files of their own with the licence line.
            A size is the size of the mapped shape, never the area of a title deed, and no measure of importance.
  areas     province: the master's label is an official province name (or the label the master's count view
            corrected, by record id). District: the master's label, without the word for district, is an official
            district name of that province, or the short form `เมือง` for the capital district; no near spelling.
            A row whose district is not stated that way stays in its province with the label as the master wrote it.
            A row with an empty district column whose address (never published) names exactly one official district
            of its province after a word for district (อำเภอ, อ., เขต) takes that district, and says so (flag bit 6).
            A row with a drawn point whose master states no district at all takes the district its point stands
            in (flag bit 7); a row that writes a district label the page cannot read stays in its province, with or
            without a point. Subdistrict (0.2.0): a row with a drawn point stands in the subdistrict its point is
            in (the outlines CityMETER · Administrative Area publishes; a point in another district than the row
            states places nothing); a row without a point stands in a subdistrict only when the master's
            subdistrict text is exactly an official subdistrict name of the row's own district. Every other row
            stays counted in its district, or in its province. Counting does not change with a point: shown,
            counted, statuses and the totals of the country and of every province are what the master says.

Frames come from the family, never drawn here: provinces and districts from CityMETER · Grocery at the commit the
recipe pins (data/areas.json, data/geo), English district names from CityMETER · Hospital's area index, subdistrict
names and outlines from CityMETER · Administrative Area (data/subdistricts).
"""
import argparse, gzip, hashlib, json, math, re, sys
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MASTER_TITLE = 'CityMETER Temple Thailand — Research Master'
REGISTRY_ID = 'research.TH.temple'
PRODUCT_DATASET = 'placeOfWorship'
ID_PREFIX = 'TP-R-'

# ---- the master's vocabulary, as explicit lists ------------------------------------------------------------------
TABS = ['01_PLACES', '04_OBSERVATIONS', '14_SOURCES', 'MCP_DECISIONS', 'MCP_COUNT_VIEW', 'MCP_POLICY', '17_COVERAGE',
        '11_HISTORICAL_LAND', '24_PLACE_HISTORY_TEMPLES', '09_SPATIAL_LINKS', '07_BOUNDARIES', '08_BUILDINGS', '13_REVIEW']

# religion (01_PLACES.religion) -> the page's group. Six groups; the label names the place, never people.
GROUPS = [
    {'id': 'buddhist', 'th': 'วัดและที่พักสงฆ์', 'en': 'Buddhist temples and monastic residences', 'shortTh': 'วัด', 'shortEn': 'Buddhist temples',
     'values': ['Buddhism']},
    {'id': 'islam', 'th': 'มัสยิด', 'en': 'Mosques', 'shortTh': 'มัสยิด', 'shortEn': 'Mosques', 'values': ['Islam']},
    {'id': 'christian', 'th': 'โบสถ์และคริสตจักร', 'en': 'Churches', 'shortTh': 'โบสถ์', 'shortEn': 'Churches', 'values': ['Christianity']},
    {'id': 'sikh', 'th': 'ศาสนสถานซิกข์', 'en': 'Sikh places of worship', 'shortTh': 'ซิกข์', 'shortEn': 'Sikh', 'values': ['Sikh']},
    {'id': 'hindu', 'th': 'เทวสถานพราหมณ์–ฮินดู', 'en': 'Hindu and Brahmin temples', 'shortTh': 'ฮินดู', 'shortEn': 'Hindu',
     'values': ['Hinduism', 'Brahmanism-Hinduism']},
    {'id': 'other', 'th': 'ศาสนสถานอื่น', 'en': 'Other places of worship', 'shortTh': 'อื่น', 'shortEn': 'Other',
     'values': ['Judaism', 'Jainism', 'Baha’i', 'Chinese folk / syncretic; exact religion unassigned',
                'Chinese religious shrine; exact tradition unassigned', 'Chinese folk religion / syncretic']},
]

# site_type (01_PLACES.site_type) -> the kind of listing.
KINDS = {
    'registered_buddhist_temple': ('วัดในทะเบียนวัด', 'Temple in the temple register'),
    'church_register_listing': ('คริสตจักรหรือโบสถ์ในทะเบียน', 'Church in the register'),
    'mosque_directory_listing': ('มัสยิดในทำเนียบ', 'Mosque in the directory'),
    'religious_organization_or_worship_premise_listing': ('องค์กรศาสนาหรือศาสนสถานที่ทะเบียนรายงาน', 'Religious organisation or worship premise the register reports'),
    'temple_or_association_listing': ('เทวสถานหรือสมาคมที่ทะเบียนรายงาน', 'Temple or association the register reports'),
    'network_worship_site_candidate': ('สถานที่ในทำเนียบของเครือข่ายศาสนา', 'Site in a religious network’s own directory'),
    'worship_place_candidate': ('ศาสนสถานจากทำเนียบของชุมชนศาสนา', 'Place of worship from a community’s own directory'),
    'event_named_worship_site_candidate': ('ศาสนสถานที่ประกาศหรือข่าวกล่าวถึง', 'Place of worship a dated notice names'),
    'monastic_residence': ('ที่พักสงฆ์หรือสำนักสงฆ์', 'Monastic residence'),
    'planned_temple': ('ศาสนสถานที่อยู่ระหว่างก่อสร้าง', 'Place of worship under construction'),
    'multiple_or_private_house_worship_program': ('กิจกรรมศาสนกิจที่ไม่มีสถานที่ประจำ', 'Worship programme without a fixed premise'),
}

COUNTED_LAYERS = ['active_scope_research_candidate']
WAITING_LAYERS = {
    'source_cancelled_duplicate': 'cancelled',
    'held_source_anomaly': 'held_anomaly',
    'planned_or_under_construction': 'planned',
    'held_program_not_fixed_public_premise': 'not_fixed_premise',
}
COUNTED_GRAINS = ['source_listing_candidate', 'organization_or_site_listing', 'network_location_candidate']
WAITING_GRAINS = {
    'event_site_candidate': 'event_notice_only',
    'cancelled_register_record': 'cancelled',
    'network_program_not_single_site': 'not_fixed_premise',
}
IDENTITY_STATUS = ['source_record_candidate_not_accepted_physical_site']
COUNT_ROLE = ['exclude_from_verified_active_site_total']
# 04_OBSERVATIONS.review_flags_raw of a row's primary observation. A flag holding one of these phrases says the row
# may be the same place as a row of another source and must not be added.
NOT_ADDITIVE = ['not additive', 'overlaps unresolved', 'Mayalreadyexist']
# Flags that say nothing about a second count of the same place (read for a counted row; anything else stops the build).
NEUTRAL_FLAGS = [
    '', 'Sunni/Shia not inferred', 'repeated exact location key', 'digits_in_name_review',
    'organization listing does not prove independently verified worship premise', 'missing_province',
    'sect_conflict_nob_chinese_vs_dhammastudy_mahanikaya',
    'Newmandirfirstentry19Jul2024; inauguration21Jul2024; communitysatsangpredates1984; currentlegalownerunverified',
]
# The status of a listing as the master states it: the first is “passes the count rule”, the others are the reasons
# a row waits, in the order the builder tests them. `totals` says whether a row of that status is in an area total.
STATUS = [
    ('counted', 'ผ่านเกณฑ์นับของทะเบียนวิจัย', 'Passes the research register’s count rule', 'ผ่านเกณฑ์นับ', 'Passes the count rule', True),
    ('not_additive', 'รอตรวจ: อาจเป็นแห่งเดียวกับรายการของแหล่งอื่น ทะเบียนวิจัยยังไม่ได้เทียบตัวตน',
     'Waiting: may be the same place as another source’s listing; the research register has not reconciled them', 'อาจซ้ำกับแหล่งอื่น', 'May repeat another source', False),
    ('event_notice_only', 'รอตรวจ: รู้จากประกาศหรือข่าวที่มีวันที่ ยังไม่อยู่ในทะเบียนของแหล่ง',
     'Waiting: known from a dated notice only, not from a register', 'รู้จากประกาศ', 'From a notice only', True),
    ('cancelled', 'รอตรวจ: ทะเบียนต้นทางระบุว่ายกเลิก', 'Waiting: marked cancelled in the source register', 'ต้นทางยกเลิก', 'Cancelled at source', False),
    ('held_anomaly', 'รอตรวจ: ทะเบียนวิจัยพักไว้เพราะข้อมูลต้นทางผิดปกติ', 'Waiting: held by the research register for a source anomaly', 'ข้อมูลต้นทางผิดปกติ', 'Source anomaly', True),
    ('planned', 'รอตรวจ: อยู่ระหว่างวางแผนหรือก่อสร้าง', 'Waiting: planned or under construction', 'กำลังก่อสร้าง', 'Under construction', True),
    ('not_fixed_premise', 'รอตรวจ: กิจกรรมที่ไม่มีสถานที่ประจำแบบเปิดสาธารณะ', 'Waiting: a programme without a fixed public premise', 'ไม่มีสถานที่ประจำ', 'No fixed premise', True),
    ('no_province', 'รอตรวจ: ทะเบียนวิจัยไม่ระบุจังหวัด', 'Waiting: no province in the research register', 'ไม่ระบุจังหวัด', 'No province', True),
]
# 13_REVIEW.review_type. Two of them name a second listing (`related_id`) that may be the same place.
REVIEW_TYPES = ['potential_cross_source_duplicate', 'organization_roster_expansion', 'same_metric_period_count_conflict',
                'network_supplement_identity_review', 'source_anomaly_or_status', 'event_baseline_identity_review',
                'denomination_evidence_link_pending', 'aggregate_geometry_gap', 'aggregate_operator_gap', 'nationwide_completeness_gap']
SAME_PLACE_REVIEWS = ['potential_cross_source_duplicate', 'event_baseline_identity_review']
REVIEW_STATUS = ['pending', 'held']

# operation_status (01_PLACES): no row is confirmed as open today.
OPERATION = {
    'unknown': 'unknown',
    'source_reports_publisher_lists_regular_worship; independent_current_operation_not_verified': 'source_reports',
    'source_reports_publisher_current_visit_page; independent_current_operation_not_verified': 'source_reports',
    'source_reports_publisher_lists_center; independent_current_operation_not_verified': 'source_reports',
    'source_reports_publisher_marks_under_construction; independent_current_operation_not_verified': 'source_reports',
    'source_reports_worship_program_multiple_or_private_houses; independent_current_operation_not_verified': 'source_reports',
}
OPERATION_LABELS = [
    ('unknown', 'ยังไม่ได้ตรวจว่าเปิดทำการวันนี้', 'Not checked whether it operates today'),
    ('source_reports', 'แหล่งระบุว่ามีกิจกรรม ยังไม่ได้ตรวจยืนยัน', 'The source reports activity; not independently checked'),
]

# The master's selected point of a row.
POINT_NONE = ['not_collected']
POINT_STATUS = ['osm_element_matched', 'published_point_cited']
POINT_KINDS = {            # point_source_type -> (index in the page's list, licence class)
    'osm_named_place_node': (1, 'odbl'),
    'osm_named_place_area_reference': (2, 'odbl'),
    'citymeter_production_place_of_worship': (3, 'as_origin'),
}
# The candidates the master records and has not checked (09_SPATIAL_LINKS), by the tab that holds the geometry.
CANDIDATE_KINDS = {'07_BOUNDARIES': 4, '08_BUILDINGS': 5}
CANDIDATE_RELATION = ['candidate_only']
CANDIDATE_DECISION = ['held_needs_discriminating_address_admin_or_external_id', 'held_admin_conflict']
CANDIDATE_METHOD = ['exact label ignoring whitespace and Latin case only']
CANDIDATE_LICENCE = 'ODbL 1.0'
# religion (01_PLACES) -> the OpenStreetMap religion tags that agree with it. A geometry whose tag is one of the known
# tags of another religion is not this listing's candidate; a blank or free-text tag says nothing.
OSM_RELIGION = {'Buddhism': ['buddhist'], 'Islam': ['muslim'], 'Christianity': ['christian'], 'Sikh': ['sikh'],
                'Hinduism': ['hindu'], 'Brahmanism-Hinduism': ['hindu'], 'Judaism': ['jewish'], 'Jainism': ['jain'], 'Baha’i': ['bahai'],
                'Chinese folk / syncretic; exact religion unassigned': ['chinese_folk', 'taoist'],
                'Chinese religious shrine; exact tradition unassigned': ['chinese_folk', 'taoist'],
                'Chinese folk religion / syncretic': ['chinese_folk', 'taoist']}
OSM_RELIGION_KNOWN = ['buddhist', 'muslim', 'christian', 'sikh', 'hindu', 'jewish', 'jain', 'bahai', 'chinese_folk', 'taoist', 'shinto', 'animist']
POINT_LABELS = [
    None,
    {'id': 'osm_named_place_node', 'th': 'จุดของสถานที่ชื่อเดียวกันใน OpenStreetMap ที่ทะเบียนวิจัยเลือก', 'en': 'The OpenStreetMap node of the place of the same name, selected by the research register',
     'licence': 'odbl', 'selected': True},
    {'id': 'osm_named_place_area_reference', 'th': 'จุดอ้างอิงในพื้นที่ของสถานที่ชื่อเดียวกันใน OpenStreetMap ที่ทะเบียนวิจัยเลือก',
     'en': 'A reference point inside the OpenStreetMap area of the place of the same name, selected by the research register', 'licence': 'odbl', 'selected': True},
    {'id': 'citymeter_production_place_of_worship', 'th': 'จุดที่ CityMETER เผยแพร่สำหรับสถานที่เดียวกัน ที่ทะเบียนวิจัยเลือก',
     'en': 'The point CityMETER publishes for the same place, selected by the research register', 'licence': 'as_origin', 'selected': True},
    {'id': 'osm_candidate_area_reference', 'th': 'จุดอ้างอิงในพื้นที่ชื่อเดียวกันใน OpenStreetMap ที่ทะเบียนวิจัยบันทึกไว้และยังไม่ได้ตรวจ',
     'en': 'A reference point inside an OpenStreetMap area of the same name, recorded by the research register and not yet checked', 'licence': 'odbl', 'selected': False},
    {'id': 'osm_candidate_building_reference', 'th': 'จุดอ้างอิงในอาคารชื่อเดียวกันใน OpenStreetMap ที่ทะเบียนวิจัยบันทึกไว้และยังไม่ได้ตรวจ',
     'en': 'A reference point inside an OpenStreetMap building of the same name, recorded by the research register and not yet checked', 'licence': 'odbl', 'selected': False},
    # 0.2.0: found by a name and an area (tab 25_OSM_NAME_POINTS). `thBangkok`: the same words with Bangkok's nouns.
    {'id': 'osm_same_name_in_subdistrict', 'th': 'พบชื่อเดียวกันในตำบลเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง',
     'thBangkok': 'พบชื่อเดียวกันในแขวงเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง',
     'en': 'Found under the same name in the same subdistrict on OpenStreetMap; its position is not yet checked', 'licence': 'odbl', 'selected': False, 'byName': True},
    {'id': 'osm_same_name_wider', 'th': 'พบชื่อเดียวกันในอำเภอเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง',
     'thBangkok': 'พบชื่อเดียวกันในเขตเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง',
     'en': 'Found under the same name in the same district on OpenStreetMap; its position is not yet checked', 'licence': 'odbl', 'selected': False, 'byName': True},
]
# ---- the register's tab 25_OSM_NAME_POINTS (0.2.0): a place of the same name on OpenStreetMap ---------------------
NAME_TAB, NAME_METHOD_TAB, NAME_SAMPLE_TAB = '25_OSM_NAME_POINTS', '26_OSM_NAME_METHOD', '27_OSM_NAME_SAMPLE_CHECK'
NAME_COLUMNS = ['record_id', 'name', 'religion_group', 'province_code', 'district_code', 'subdistrict', 'match_method', 'use_on_web', 'osm_ref', 'osm_name',
                'osm_feature', 'osm_religion', 'latitude', 'longitude', 'row_had_point', 'distance_from_row_point_m', 'grounds_osm_ref', 'grounds_sqm',
                'osm_data_date', 'license', 'check_status']
# match_method -> the index in the page's list of point kinds: the same name in the same subdistrict, or wider.
NAME_METHODS = {'name_subdistrict': 6, 'name_district': 7, 'name_loose_subdistrict': 7, 'point_in_named_area': 7}
NAME_USE = {'yes': True, 'review': False, 'no': False}   # use_on_web: only `yes` may be drawn
NAME_FEATURES = ['grounds', 'building', 'point']
NAME_HAD_POINT = {'yes': True, 'no': False}
NAME_CHECK = ['not_checked_place_by_place']        # any other value: somebody checked a row; the words of the page must be read again
NAME_LICENCE = '© OpenStreetMap contributors, ODbL 1.0'
OSM_ELEMENT = re.compile(r'^https://www\.openstreetmap\.org/(node|way|relation)/(\d+)$')
SAMPLE_COLUMNS = ['sample_no', 'record_id', 'match_method']
# What an independent look at the sample found, as the build is told (the verdicts are not in the workbook).
SAMPLE_VERDICTS = ['same_place', 'name_in_area', 'wrong_place', 'undecided']
# The grounds: published in files of their own, by the first digit of the province code.
GROUNDS_SCHEMA = 'citymeter-temple-grounds/1'
GROUNDS_LICENCE = '© OpenStreetMap contributors (ODbL 1.0)'
GROUNDS_FILE_MAX_BYTES = 400_000
GROUNDS_MAX_FILES = 20
GROUNDS_MIN_SQM = 100                # a mapped shape smaller than this holds no building of a place: not drawn as grounds
GROUNDS_DECIMALS = 6
# Subdistricts: the outlines CityMETER · Administrative Area publishes (the shell reads the same files on the page).
SUBDISTRICT_SCHEMA = 'citymeter-subdistricts/1'
NEAR_EDGE_M = 150                    # js/shell/subareas.js NEAR_M: a point outside every outline belongs to one this close
# point_license (01_PLACES), by how the text begins.
POINT_LICENCE = [('© OpenStreetMap contributors, ODbL 1.0', 'odbl'), ('CityMETER production', 'as_origin')]
# MCP_DECISIONS.rights_status of a record -> the licence class of its record source.
RECORD_RIGHTS = {'g0_open_data_common': 'open', 'rights_unresolved': 'not_specified', 'not_used_in_public_projection': 'not_assessed'}
SOURCE_RIGHTS = ['not_republicaton_cleared_by_access', 'rights_not_confirmed_for_publication']   # 14_SOURCES.rights_status, the sheet's spelling
LICENCES = [
    {'id': 'open', 'th': 'ผู้เผยแพร่ระบุ Open Data Common (G0)', 'en': 'The publisher states Open Data Common (G0)'},
    {'id': 'not_specified', 'th': 'แหล่งไม่ระบุสัญญาอนุญาต', 'en': 'The source states no licence'},
    {'id': 'not_assessed', 'th': 'ทะเบียนวิจัยยังไม่ได้ตรวจสัญญาอนุญาตของแหล่งนี้', 'en': 'The research register has not assessed this source’s licence'},
    {'id': 'odbl', 'th': '© ผู้ร่วมสร้าง OpenStreetMap · ODbL 1.0', 'en': '© OpenStreetMap contributors · ODbL 1.0'},
    {'id': 'as_origin', 'th': 'สิทธิ์เผยแพร่ตามแหล่งต้นทางของจุด', 'en': 'Publication rights as the point’s original source'},
]

# The record sources the page names (14_SOURCES.source_id); a hashed id is read by its family.
SOURCES = {
    'NOB-REG-2024': ('ทะเบียนวัด สำนักงานพระพุทธศาสนาแห่งชาติ', 'Temple register, National Office of Buddhism'),
    'CHR-SOURCE-01': ('ทะเบียนศาสนสถานคริสต์ กรมการศาสนา', 'Christian places register, Department of Religious Affairs'),
    'CHR-SOURCE-02': ('ทะเบียนวัดคาทอลิกตามกฎหมาย กรมการศาสนา', 'Legal roster of Catholic churches, Department of Religious Affairs'),
    'CICOT-DIR': ('ทำเนียบมัสยิด สำนักงานคณะกรรมการกลางอิสลามแห่งประเทศไทย', 'Mosque directory, Central Islamic Council of Thailand'),
    'DRA-SIKH': ('รายงานศาสนสถานซิกข์ กรมการศาสนา', 'Sikh places reported, Department of Religious Affairs'),
    'DRA-HINDU': ('รายงานศาสนสถานพราหมณ์–ฮินดู กรมการศาสนา', 'Brahmin–Hindu places reported, Department of Religious Affairs'),
    'NETWORK-SOURCE': ('ทำเนียบของเครือข่ายศาสนา', 'A religious network’s own directory'),
    'CHR-SOURCE-10': ('ทำเนียบสถานที่ของศาสนจักรของพระเยซูคริสต์แห่งวิสุทธิชนยุคสุดท้าย', 'Location finder of The Church of Jesus Christ of Latter-day Saints'),
    'CHR-SOURCE-09': ('ทำเนียบวัดของเขตปกครองออร์โธดอกซ์ในประเทศไทย', 'Parish directory of the Orthodox diocese in Thailand'),
    'ANAM-DIRECTORY-2026': ('ทำเนียบวัดของคณะสงฆ์อนัมนิกายแห่งประเทศไทย', 'Temple directory of the Anam Nikaya Sangha of Thailand'),
    'PRIMARY': ('หน้าเว็บของชุมชนศาสนาหรือหน่วยงานที่กล่าวถึงสถานที่', 'A page of the community or an agency that names the place'),
    'EVENT-SOURCE': ('ประกาศหรือข่าวที่มีวันที่', 'A dated notice or news item'),
}
THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
DISTRICT_WORDS = ('กิ่งอำเภอ', 'อำเภอ', 'กิ่ง', 'เขต', 'อ.')
SUBDISTRICT_WORDS = ('ตำบล', 'แขวง', 'ต.')
BORDER_TOLERANCE_DEG = 0.02          # about 2 km: the frames are simplified
# The district an address names: a word for district, then an official district name of the row's province.
DISTRICT_IN_ADDRESS = re.compile(r'(?:(?:อำเภอ|อ\.|เขต)\s*)+')      # one word for district, or two in a row (“อ.เขต…”)
THAI_LETTER = re.compile(r'[\u0E01-\u0E3A\u0E40-\u0E4E]')
TH_BOX = (97.0, 5.3, 106.0, 20.8)
NO_PROVINCE_FILE = '00'              # data/p/00.json: the detail of the rows without a province
PRIVATE_HOSTS = re.compile(r'(^|\.)(docs|drive|sheets)\.google\.com$|(^|\.)googleusercontent\.com$')
PERSONAL_HOSTS = re.compile(r'(^|\.)(linkedin|facebook|instagram|x|twitter|tiktok|line)\.(com|me)$')
PHONE = re.compile(r'(?<!\d)(?:\+66|0)\d{1,2}[\s\-.]?\d{3}[\s\-.]?\d{3,4}(?!\d)')
# What a street address looks like when a source writes one into a name: a street word, a house number or a postcode.
STREET = re.compile(r'ถนน|ถ\.|ซอย|ซ\.|หมู่|\bRoad\b|\bRd\b|\bSoi\b|\bMoo\b|\bThanon\b|\bStreet\b|\bM\.\d|\d+\s*/\s*\d+|(?<!\d)\d{5}(?!\d)|, TH,', re.I)
ADDRESS_LEFT = re.compile(r'(?<!\d)\d{5}(?!\d)|\d+\s*/\s*\d+')
# Sources whose record pages are named after a street address: a row of theirs links to the source's start page only.
ADDRESS_NAMED_PAGES = ['CHR-SOURCE-10']
URL_ADDRESS = re.compile(r'(?:^|[-/_.])(?:road|rd|soi|moo|thanon|street)(?:[-/_.]|$)', re.I)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def text(v):
    if v is None:
        return ''
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return re.sub(r'\s+', ' ', str(v)).strip()


def num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if x == x and abs(x) != float('inf') else None


def truth(v):
    return v is True or text(v).lower() == 'true'


def public_url(v):
    """A source link the page may show: https, never a link into a research workspace or to a person's own page."""
    s = text(v).split()[0] if text(v) else ''
    m = re.match(r'^https://([^/?#]+)', s)
    if not m or PRIVATE_HOSTS.search(m[1].lower()) or PERSONAL_HOSTS.search(m[1].lower()):
        return ''
    return s


def clean_name(v):
    """A listing's name as its source writes it, on one line, without a telephone number or a street address written into it."""
    s = re.sub(r'\s{2,}', ' ', PHONE.sub('', text(v))).strip(' -·,/|')
    head, sep, tail = s.partition(' — ')
    if sep and STREET.search(tail):                                    # "Name — street address"
        s = head
    return s.strip(' —–-|,')


def thai_day(iso):
    y, m, d = (int(x) for x in iso.split('-'))
    return f'{d} {THAI_MONTHS[m - 1]} {y + 543}'


def en_day(iso):
    y, m, d = (int(x) for x in iso.split('-'))
    return f'{d} {EN_MONTHS[m - 1]} {y}'


def as_of_labels(raw):
    """The master's `source_as_of` as the page says it, in Thai and in English. A wording that is not known stops the build."""
    s = text(raw)
    day = r'(\d{4}-\d{2}-\d{2})'
    if m := re.fullmatch(day, s):
        return thai_day(m[1]), en_day(m[1])
    if m := re.fullmatch(r'(\d{4})-(\d{2})', s):
        return f'{THAI_MONTHS[int(m[2]) - 1]} {int(m[1]) + 543}', f'{EN_MONTHS[int(m[2]) - 1]} {m[1]}'
    if m := re.fullmatch(r'BE (\d{4})', s):
        return f'พ.ศ. {m[1]}', f'{int(m[1]) - 543} (B.E. {m[1]})'
    if s == '2024 legal resource; individual dates vary':
        return 'ชุดข้อมูล พ.ศ. 2567 วันที่ของแต่ละรายการต่างกัน', '2024 resource; record dates vary'
    if m := re.fullmatch(rf'directory retrieved {day}; record date unspecified', s):
        return f'อ่านทำเนียบ {thai_day(m[1])} แหล่งไม่ระบุวันที่ของรายการ', f'directory read {en_day(m[1])}; record date not stated'
    if m := re.fullmatch(rf'directory retrieved {day}; entry date {day}', s):
        return f'อ่านทำเนียบ {thai_day(m[1])} วันที่ของรายการ {thai_day(m[2])}', f'directory read {en_day(m[1])}; entry dated {en_day(m[2])}'
    if m := re.fullmatch(rf'directory retrieved {day}', s):
        return f'อ่านทำเนียบ {thai_day(m[1])}', f'directory read {en_day(m[1])}'
    if m := re.fullmatch(rf'recorddate_unspecified; retrieved{day}', s):
        return f'อ่านเมื่อ {thai_day(m[1])} แหล่งไม่ระบุวันที่ของรายการ', f'read {en_day(m[1])}; record date not stated'
    if m := re.fullmatch(rf'retrieved{day}', s):
        return f'อ่านเมื่อ {thai_day(m[1])}', f'read {en_day(m[1])}'
    sys.exit(f'source_as_of: a wording the builder does not know: {s!r}')


# ---- reading the export: once, tab by tab, with a cache of the tabs beside it ---------------------------------------
def tab_rows_from_xlsx(path, tabs):
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    out = {}
    for name in tabs:
        if name not in wb.sheetnames:
            sys.exit(f'The export has no tab {name!r}')
        rows = []
        for row in wb[name].iter_rows(values_only=True):
            r = [v.isoformat() if isinstance(v, (datetime, date)) else v for v in row]
            while r and r[-1] is None:
                r.pop()
            rows.append(r)
        out[name] = rows
    return out


def read_tabs(master, sha, cache_dir, tabs):
    """Rows of the tabs the builder reads. With --tab-cache the export is opened once: later builds read the cache of the same SHA-256."""
    if cache_dir:
        cache = Path(cache_dir) / f'tabs-{sha[:16]}.json.gz'
        if cache.exists():
            with gzip.open(cache, 'rt', encoding='utf-8') as f:
                got = json.load(f)
            if got.get('sha256') == sha and all(t in got['tabs'] for t in tabs):
                return got['tabs']
    got = tab_rows_from_xlsx(master, tabs)
    if cache_dir:
        Path(cache_dir).mkdir(parents=True, exist_ok=True)
        with gzip.open(Path(cache_dir) / f'tabs-{sha[:16]}.json.gz', 'wt', encoding='utf-8') as f:
            json.dump({'sha256': sha, 'tabs': got}, f, ensure_ascii=False)
    return got


def table(rows, tab):
    head = [text(h) for h in rows[0]]
    if len(set(head)) != len(head):
        sys.exit(f'{tab}: a column name stands twice')
    return [dict(zip(head, r + [None] * (len(head) - len(r)))) for r in rows[1:] if any(v not in (None, '') for v in r)]


def need(rows, tab, columns):
    for c in columns:
        if rows and c not in rows[0]:
            sys.exit(f'{tab}: the master has no column {c!r}')


# ---- the register's tabs 25–27, the grounds, the subdistricts (0.2.0) ------------------------------------------------
def read_name_tabs(path):
    """The workbook that equals the register's three tabs: the points (rows as dicts), the method (key -> value), the sample."""
    got = tab_rows_from_xlsx(path, [NAME_TAB, NAME_METHOD_TAB, NAME_SAMPLE_TAB])
    points = table(got[NAME_TAB], NAME_TAB)
    need(points, NAME_TAB, NAME_COLUMNS)
    if not points:
        sys.exit(f'{NAME_TAB} holds no row')
    method = {text(r[0]): r[1] for r in got[NAME_METHOD_TAB][1:] if r and text(r[0])}
    sample = table(got[NAME_SAMPLE_TAB], NAME_SAMPLE_TAB)
    need(sample, NAME_SAMPLE_TAB, SAMPLE_COLUMNS)
    return points, method, sample


def read_sample_verdicts(arg, rows):
    """`same_place=1,name_in_area=59,…` -> {verdict: n}; the four verdicts, whole numbers, adding up to the sample."""
    got = {}
    for part in arg.split(','):
        k, _, v = part.partition('=')
        if k.strip() not in SAMPLE_VERDICTS or not v.strip().isdigit() or k.strip() in got:
            sys.exit(f'--sample-verdicts: {part!r} is not one of {SAMPLE_VERDICTS} with a number')
        got[k.strip()] = int(v)
    if set(got) != set(SAMPLE_VERDICTS) or sum(got.values()) != rows:
        sys.exit(f'--sample-verdicts must name {SAMPLE_VERDICTS} and add up to the {rows} rows of {NAME_SAMPLE_TAB}')
    return {k: got[k] for k in SAMPLE_VERDICTS}


def element_of(url):
    """`way/123` of an OpenStreetMap link, '' for anything else."""
    m = re.search(r'openstreetmap\.org/(node|way|relation)/(\d+)', text(url))
    return f'{m[1]}/{m[2]}' if m else ''


def read_grounds(path):
    """The outlines of the grounds by OpenStreetMap element (`way/1`, `relation/2`): {'sqm', 'rings'}, rings a
    MultiPolygon in lon/lat. A line of another shape stops the build."""
    out = {}
    with open(path, encoding='utf-8') as f:
        for n, line in enumerate(f, 1):
            if not line.strip():
                continue
            o = json.loads(line)
            m = re.fullmatch(r'([wr])(\d+)', text(o.get('osm')))
            rings, sqm = o.get('rings'), num(o.get('m2'))
            if not m or sqm is None or sqm <= 0 or not isinstance(rings, list) or not rings:
                sys.exit(f'grounds line {n}: no element, no size or no rings')
            for polygon in rings:
                if not isinstance(polygon, list) or not polygon:
                    sys.exit(f'grounds line {n}: an empty polygon')
                for ring in polygon:
                    if len(ring) < 4 or ring[0] != ring[-1]:
                        sys.exit(f'grounds line {n}: a ring that is not closed')
                    for x, y in ring:
                        if not (TH_BOX[0] <= x <= TH_BOX[2] and TH_BOX[1] <= y <= TH_BOX[3]) or round(x, GROUNDS_DECIMALS) != x or round(y, GROUNDS_DECIMALS) != y:
                            sys.exit(f'grounds line {n}: a coordinate outside the country or with more than {GROUNDS_DECIMALS} decimals')
            key = f'{"way" if m[1] == "w" else "relation"}/{m[2]}'
            if key in out:
                sys.exit(f'grounds line {n}: {key} stands twice')
            out[key] = {'sqm': int(round(sqm)), 'rings': rings}
    return out


def metres(lat):
    """Metres of one degree of longitude and of latitude at a latitude."""
    return 111320 * math.cos(math.radians(lat)), 110574


def metres_between(a, b):
    kx, ky = metres((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky)


def metres_to_rings(rings, lon, lat):
    """Metres from a point to a MultiPolygon in lon/lat: 0 when it stands in it."""
    from shapely.geometry import MultiPolygon, Point, Polygon
    kx, ky = metres(lat)
    scale = lambda ring: [(x * kx, y * ky) for x, y in ring]
    shape_m = MultiPolygon([Polygon(scale(polygon[0]), [scale(h) for h in polygon[1:]]) for polygon in rings])
    return shape_m.distance(Point(lon * kx, lat * ky))


def load_subdistricts(aa, provinces, districts):
    """The official subdistricts of every province as CityMETER · Administrative Area publishes them:
    {province abbr: {'units': [(code, name, shape)], 'tree', 'names': {district code: {name: code}}}} and the
    receipt of the files. The districts must be the page's own, by code and by name."""
    from shapely import STRtree
    from shapely.geometry import MultiPolygon, Polygon

    def ring(steps):
        out, x, y = [], 0, 0
        for i in range(0, len(steps) - 1, 2):
            x += steps[i]
            y += steps[i + 1]
            out.append((x / 1e5, y / 1e5))
        return out
    folder = Path(aa) / 'data/subdistricts'
    own = {d['code']: d['name'] for d in districts}
    seen, index, digest, units_n = {}, {}, hashlib.sha256(), 0
    for p in provinces:
        path = folder / f'{p["abbr"]}.json'
        if not path.exists():
            sys.exit(f'Administrative Area has no subdistrict file for {p["abbr"]}')
        raw = path.read_bytes()
        digest.update(raw)
        doc = json.loads(raw)
        if doc.get('schema') != SUBDISTRICT_SCHEMA or doc.get('province') != p['abbr'] or doc.get('dopa') != p['code']:
            sys.exit(f'{path.name}: not the subdistrict file of province {p["code"]}')
        for d in doc['districts']:
            seen[d[0]] = d[1]
        units, names = [], defaultdict(dict)
        for code, name, _name_en, _sqm, _lon, _lat, polygons in doc['units']:
            if not re.fullmatch(r'\d{6}', code) or code[:2] != p['code'] or code[:4] not in own:
                sys.exit(f'{path.name}: subdistrict {code!r} is in no district of the page')
            if name in names[code[:4]]:
                sys.exit(f'{path.name}: two subdistricts of district {code[:4]} share the name {name!r}')
            names[code[:4]][name] = code
            units.append((code, name, MultiPolygon([Polygon(ring(q[0]), [ring(h) for h in q[1:]]) for q in polygons])))
        index[p['abbr']] = {'units': units, 'tree': STRtree([u[2] for u in units]), 'names': names}
        units_n += len(units)
    if seen != own:
        sys.exit('Administrative Area and the page name different districts')
    return index, {'files': len(provinces), 'districts': len(seen), 'subdistricts': units_n, 'sha256OfFilesInCodeOrder': digest.hexdigest()}


def subdistrict_at(province, lon, lat):
    """The subdistrict a point stands in: (code, metres outside its outline). Outside every outline, the nearest
    one within NEAR_EDGE_M (a pier, a bridge, a simplified edge), as the page's shared module does; else None."""
    from shapely.geometry import Point
    from shapely.ops import nearest_points
    here = Point(lon, lat)
    units, tree = province['units'], province['tree']
    for i in sorted(tree.query(here)):
        if units[i][2].covers(here):
            return units[i][0], 0.0
    reach = NEAR_EDGE_M / 100000.0                       # degrees, generous: the metres are measured below
    best = None
    for i in sorted(tree.query(here.buffer(reach))):
        on_edge = nearest_points(units[i][2], here)[0]
        d = metres_between((on_edge.x, on_edge.y), (lon, lat))
        if d <= NEAR_EDGE_M and (best is None or d < best[1]):
            best = (units[i][0], d)
    return best


# ---- geometry --------------------------------------------------------------------------------------------------
def load_frames(grocery):
    from shapely.geometry import shape
    areas = json.loads((grocery / 'data/areas.json').read_text(encoding='utf-8'))
    pf, df = areas['provinces']['fields'], areas['districts']['fields']
    provinces = [dict(zip(pf, r)) for r in areas['provinces']['rows']]
    districts = [dict(zip(df, r)) for r in areas['districts']['rows']]
    outlines = json.loads((grocery / 'data/geo/provinces.json').read_text(encoding='utf-8'))
    shapes = {f['id']: shape(f['geometry']) for f in outlines['features']}
    return provinces, districts, outlines, shapes


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--master', required=True, help='the xlsx export of the research master (never copied into the tree)')
    ap.add_argument('--master-sha256', default='', help='stop unless the export has this SHA-256 (the receipt)')
    ap.add_argument('--tab-cache', default='', help='a folder outside the tree: the tabs read from the export are cached there by SHA-256')
    ap.add_argument('--grocery', required=True, help='CityMETER · Grocery at the pinned commit (areas and outlines)')
    ap.add_argument('--grocery-commit', default='', help='the commit of that checkout, for the receipt')
    ap.add_argument('--hospital', required=True, help='CityMETER · Hospital at its pinned commit (English district names)')
    ap.add_argument('--hospital-commit', default='')
    ap.add_argument('--name-points', required=True, help='the xlsx that equals the register’s tabs 25_OSM_NAME_POINTS, 26_OSM_NAME_METHOD and 27_OSM_NAME_SAMPLE_CHECK (never copied into the tree)')
    ap.add_argument('--name-points-sha256', default='', help='stop unless that workbook has this SHA-256 (the receipt)')
    ap.add_argument('--grounds', required=True, help='the outlines of the grounds, one JSON object a line: {"osm", "m2", "rings"} (never copied into the tree)')
    ap.add_argument('--grounds-sha256', default='', help='stop unless the outlines file has this SHA-256')
    ap.add_argument('--sample-verdicts', required=True, help='what the independent look at the sample of tab 27 found: same_place=N,name_in_area=N,wrong_place=N,undecided=N')
    ap.add_argument('--sample-checked-on', required=True, help='the day of that look (YYYY-MM-DD)')
    ap.add_argument('--subdistricts', required=True, help='CityMETER · Administrative Area (data/subdistricts: the official subdistricts and their outlines)')
    ap.add_argument('--subdistricts-commit', default='', help='the commit of that checkout, for the receipt')
    ap.add_argument('--read-on', required=True, help='the day the master was exported (YYYY-MM-DD)')
    ap.add_argument('--built-on', default='', help='the day of this build, read from the clock (YYYY-MM-DD); the day the master was read when left out')
    ap.add_argument('--out', default=str(ROOT / 'data'))
    a = ap.parse_args()
    out = Path(a.out)
    grocery, hospital = Path(a.grocery), Path(a.hospital)
    master_sha = sha256_file(a.master)
    if a.master_sha256 and a.master_sha256 != master_sha:
        sys.exit(f'The export is not the one of the receipt: {master_sha}')
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', a.read_on):
        sys.exit('--read-on is a day, YYYY-MM-DD')
    built_on = a.built_on or a.read_on
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', built_on) or built_on < a.read_on:
        sys.exit('--built-on is a day, YYYY-MM-DD, not before the day the master was read')

    name_sha, grounds_sha = sha256_file(a.name_points), sha256_file(a.grounds)
    if a.name_points_sha256 and a.name_points_sha256 != name_sha:
        sys.exit(f'The workbook of the name points is not the one of the receipt: {name_sha}')
    if a.grounds_sha256 and a.grounds_sha256 != grounds_sha:
        sys.exit(f'The outlines of the grounds are not the ones of the receipt: {grounds_sha}')
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', a.sample_checked_on):
        sys.exit('--sample-checked-on is a day, YYYY-MM-DD')

    tabs = read_tabs(a.master, master_sha, a.tab_cache, TABS)
    name_points, name_method, name_sample = read_name_tabs(a.name_points)
    sample_verdicts = read_sample_verdicts(a.sample_verdicts, len(name_sample))
    grounds = read_grounds(a.grounds)
    places = table(tabs['01_PLACES'], '01_PLACES')
    need(places, '01_PLACES', ['record_id', 'name', 'religion', 'province', 'district', 'subdistrict', 'site_type', 'record_grain',
                               'identity_status', 'operation_status', 'layer', 'count_role', 'primary_observation_id', 'source_as_of',
                               'source_url', 'geometry_status', 'latitude', 'longitude', 'point_source_type', 'point_source_ref',
                               'point_read_on', 'point_license', 'canonical_site_id', 'address'])
    observations = {text(o['observation_id']): o for o in table(tabs['04_OBSERVATIONS'], '04_OBSERVATIONS')}
    sources = {text(s['source_id']): s for s in table(tabs['14_SOURCES'], '14_SOURCES')}
    decisions = {text(d['source_id']): d for d in table(tabs['MCP_DECISIONS'], 'MCP_DECISIONS')}
    count_view = {text(c['id']): c for c in table(tabs['MCP_COUNT_VIEW'], 'MCP_COUNT_VIEW')}
    policy = {text(r[0]): text(r[1]) for r in tabs['MCP_POLICY'][1:] if r}
    coverage = table(tabs['17_COVERAGE'], '17_COVERAGE')
    links = table(tabs['09_SPATIAL_LINKS'], '09_SPATIAL_LINKS')
    need(links, '09_SPATIAL_LINKS', ['geometry_id', 'record_id', 'match_method', 'admin_conflict', 'relation', 'identity_decision', 'selected_boundary'])
    reviews = table(tabs['13_REVIEW'], '13_REVIEW')
    need(reviews, '13_REVIEW', ['review_type', 'record_id', 'related_id', 'status'])
    geometries = {}
    for tab in CANDIDATE_KINDS:
        rows_ = table(tabs[tab], tab)
        need(rows_, tab, ['geometry_id', 'derived_representative_lon', 'derived_representative_lat', 'religion_source', 'source_url', 'license', 'retrieved_on', 'selected_boundary'])
        for g in rows_:
            gid = text(g['geometry_id'])
            if gid in geometries:
                sys.exit(f'{gid}: a geometry stands in two tabs')
            geometries[gid] = {'tab': tab, 'lon': num(g['derived_representative_lon']), 'lat': num(g['derived_representative_lat']),
                               'religion': text(g['religion_source']), 'url': public_url(g['source_url']), 'licence': text(g['license']),
                               'readOn': text(g['retrieved_on'])[:10], 'selected': truth(g['selected_boundary'])}

    # ---- areas: the family's frames ---------------------------------------------------------------------------
    provinces, districts, outlines, shapes = load_frames(grocery)
    subdistricts, subdistrict_receipt = load_subdistricts(a.subdistricts, provinces, districts)
    hospital_index = json.loads((hospital / 'data/area-index.json').read_text(encoding='utf-8'))['areas']
    district_en = dict(zip(hospital_index['id'], hospital_index['nameEn']))
    district_th = dict(zip(hospital_index['id'], hospital_index['name']))
    prov_by_name = {p['name']: i for i, p in enumerate(provinces)}
    dist_by_name = defaultdict(dict)                 # province index -> {official district name: district index}
    for i, d in enumerate(districts):
        if district_th.get(d['code'], d['name']) != d['name']:
            sys.exit(f'District {d["code"]}: the two family indexes name it differently')
        dist_by_name[d['p']][d['name']] = i

    def strip_word(label, words):
        s = text(label)
        for w in words:
            if s.startswith(w) and len(s) > len(w):
                return s[len(w):].strip()
        return s

    def district_of(p_index, label):
        """The district a label names in its province: the official name, with or without the word for district, or the
        short form the registers write for the capital district. None when it names none: never the nearest spelling."""
        s = text(label)
        if not s:
            return None
        names = dist_by_name[p_index]
        for candidate in (s, strip_word(s, DISTRICT_WORDS)):
            if candidate in names:
                return names[candidate]
            if candidate == 'เมือง' and ('เมือง' + provinces[p_index]['name']) in names:
                return names['เมือง' + provinces[p_index]['name']]
        return None

    from shapely.geometry import Point, shape
    def district_in_address(p_index, address):
        """The district an address names, for a row whose district column is empty: (district index or None, what
        was found). Accepted only when the address names exactly one official district of the row's province right
        after a word for district, in the official spelling, and no other name after such a word. The address
        itself is read here and published nowhere."""
        s = re.sub(r'\s+', ' ', text(address))
        if not s:
            return None, 'noAddress'
        names = dist_by_name[p_index]
        ordered = sorted(names, key=len, reverse=True)
        found, marks, other = set(), 0, 0
        for m in DISTRICT_IN_ADDRESS.finditer(s):
            marks += 1
            rest = s[m.end():]
            hit = next((nm for nm in ordered if rest.startswith(nm) and (len(rest) == len(nm) or not THAI_LETTER.match(rest[len(nm)]))), None)
            if hit:
                found.add(names[hit])
            else:
                other += 1
        if not marks:
            return None, 'noWordForDistrict'
        if other:
            return None, 'nameIsNoOfficialDistrict'
        if len(found) != 1:
            return None, 'severalDistricts'
        return next(iter(found)), 'read'

    district_shapes = {}
    province_districts = {}
    for i, p in enumerate(provinces):
        geo = json.loads((grocery / f'data/geo/p/{p["code"]}.json').read_text(encoding='utf-8'))
        feats = [{'type': 'Feature', 'id': f['id'] if 'id' in f else f['properties']['k'], 'properties': {'k': f['properties']['k']}, 'geometry': f['geometry']}
                 for f in geo['features'] if f['properties'].get('l') == 'd']
        if {f['properties']['k'] for f in feats} != {d['code'] for d in districts if d['p'] == i}:
            sys.exit(f'Province {p["code"]}: the outlines and the index name different districts')
        province_districts[i] = feats
        for f in feats:
            district_shapes[f['properties']['k']] = shape(f['geometry'])

    def in_province(p_index, lon, lat):
        return shapes[provinces[p_index]['code']].distance(Point(lon, lat)) <= BORDER_TOLERANCE_DEG

    def in_district(d_index, lon, lat):
        return district_shapes[districts[d_index]['code']].distance(Point(lon, lat)) <= BORDER_TOLERANCE_DEG

    # ---- every row of the master: vocabulary, status, licence class ------------------------------------------------
    group_of = {v: g['id'] for g in GROUPS for v in g['values']}
    status_ids = [s[0] for s in STATUS]
    stats = Counter()
    profile = defaultdict(Counter)                   # the rights profile, by religion as the master writes it
    unknown_flags = Counter()
    unmatched_districts = Counter()
    address_districts = Counter()        # rows with an empty district column, by what their address names
    rows = []
    for r in places:
        rid = text(r['record_id'])
        if not rid.startswith(ID_PREFIX) or not re.fullmatch(r'[0-9a-f]{18}', rid[len(ID_PREFIX):]):
            sys.exit(f'record_id of an unknown shape: {rid!r}')
        religion = text(r['religion'])
        for column, allowed in (('religion', group_of), ('site_type', KINDS), ('layer', COUNTED_LAYERS + list(WAITING_LAYERS)),
                                ('record_grain', COUNTED_GRAINS + list(WAITING_GRAINS)), ('identity_status', IDENTITY_STATUS),
                                ('count_role', COUNT_ROLE), ('operation_status', OPERATION),
                                ('geometry_status', POINT_NONE + POINT_STATUS)):
            if text(r[column]) not in allowed:
                sys.exit(f'{rid}: {column} holds a value the builder does not know: {text(r[column])!r}')
        if text(r['canonical_site_id']):
            sys.exit(f'{rid}: the master now accepts a site identity (canonical_site_id); the count rule must be read again')
        obs = observations.get(text(r['primary_observation_id']))
        dec = decisions.get(rid)
        if not obs or not dec:
            sys.exit(f'{rid}: no primary observation or no decision row in the master')
        src = sources.get(text(obs['source_id']))
        if not src or text(src['rights_status']) not in SOURCE_RIGHTS:
            sys.exit(f'{rid}: its source {text(obs["source_id"])!r} is not in 14_SOURCES with a known rights status')
        rights = text(dec['rights_status'])
        if rights not in RECORD_RIGHTS or text(dec['decision']) not in ('include', 'hold', 'exclude'):
            sys.exit(f'{rid}: MCP_DECISIONS holds a value the builder does not know')
        flag = text(obs['review_flags_raw'])
        overlapping = any(p in flag for p in NOT_ADDITIVE)

        # the point the master selected for the row
        gs, kind = text(r['geometry_status']), text(r['point_source_type'])
        lat, lon = num(r['latitude']), num(r['longitude'])
        point = 0
        point_licence = ''
        if gs in POINT_STATUS:
            if kind not in POINT_KINDS or lat is None or lon is None:
                sys.exit(f'{rid}: a selected point without a known kind or without coordinates')
            point, point_licence = POINT_KINDS[kind]
            stated = next((c for prefix, c in POINT_LICENCE if text(r['point_license']).startswith(prefix)), '')
            if stated != point_licence:
                sys.exit(f'{rid}: point_license does not say what its kind implies: {text(r["point_license"])!r}')
        elif lat is not None or lon is not None or kind:
            sys.exit(f'{rid}: coordinates or a point kind on a row whose point the master did not select')

        # province and district as the master states them
        label = text(count_view[rid]['province_label']) if rid in count_view else text(r['province'])
        p_index = prov_by_name.get(label)
        if text(r['province']) and text(r['province']) not in prov_by_name:
            stats[f'provinceLabelUnknown:{text(r["province"])}'] += 1
        if label and p_index is None:
            sys.exit(f'{rid}: a province label that is no official province: {label!r}')
        d_index = district_of(p_index, r['district']) if p_index is not None else None
        if p_index is not None and text(r['district']) and d_index is None:
            unmatched_districts[(provinces[p_index]['name'], text(r['district']))] += 1
        district_from_address = False
        if p_index is not None and not text(r['district']):
            d_index, found = district_in_address(p_index, r['address'])
            address_districts[found] += 1
            district_from_address = d_index is not None

        status = 'counted'
        layer, grain = text(r['layer']), text(r['record_grain'])
        if layer in WAITING_LAYERS:
            status = WAITING_LAYERS[layer]
        elif grain in WAITING_GRAINS:
            status = WAITING_GRAINS[grain]
        elif overlapping:
            status = 'not_additive'
        elif p_index is None:
            status = 'no_province'
        elif flag not in NEUTRAL_FLAGS:
            unknown_flags[flag] += 1

        name = clean_name(r['name'])
        if not name or PHONE.search(name) or ADDRESS_LEFT.search(name.partition(' — ')[2]):
            sys.exit(f'{rid}: the name is empty or still holds a telephone number or an address')
        rows.append({
            'id': rid, 'key': rid[len(ID_PREFIX):], 'name': name, 'religion': religion, 'group': group_of[religion],
            'kind': text(r['site_type']), 'p': p_index, 'd': d_index, 'districtLabel': text(r['district']), 'districtFromAddress': district_from_address,
            'subdistrict': strip_word(r['subdistrict'], SUBDISTRICT_WORDS), 'status': status,
            'operation': OPERATION[text(r['operation_status'])], 'asOf': text(r['source_as_of']),
            'sourceId': text(obs['source_id']), 'collection': text(obs['source_collection']), 'url': public_url(r['source_url']),
            'sourceUrl': public_url(src['source_url']), 'rights': RECORD_RIGHTS[rights], 'decision': text(dec['decision']),
            'point': point, 'pointLicence': point_licence, 'lon': lon, 'lat': lat,
            'pointRef': public_url(r['point_source_ref']) if point_licence == 'odbl' else '', 'pointReadOn': text(r['point_read_on']),
            'layer': layer, 'grain': grain, 'flag': flag, 'sameAs': '',
        })
        host = re.sub(r'^https?://([^/]+).*$', r'\1', text(r['source_url']))
        if PERSONAL_HOSTS.search(host.lower()):
            host = 'a person’s own page (link withheld)'
        pr = profile[religion]
        pr['rows'] += 1
        for k, v in (('layer', layer), ('count_role', text(r['count_role'])), ('record_grain', grain), ('host', host),
                     ('recordRights', rights), ('sourceRights', text(src['rights_status'])), ('decision', text(dec['decision'])),
                     ('pointKind', kind or 'none'), ('pointLicence', point_licence or 'none')):
            pr[f'{k}:{v}'] += 1
    if unknown_flags:
        sys.exit('Review flags of counted rows the builder does not know:\n' + '\n'.join(f'  {n} × {f!r}' for f, n in unknown_flags.items()))
    if len({r['key'] for r in rows}) != len(rows):
        sys.exit('Two rows of the master share a record_id')
    by_id = {r['id']: r for r in rows}

    # ---- which rows are in an area total ----------------------------------------------------------------------------
    # A place is counted once: a row the master flags as not additive or as a cancelled duplicate is out, and so is a
    # notice-only row that the master's review tab says resembles a listing which is itself in the totals.
    in_totals_by_status = {s[0]: s[5] for s in STATUS}
    for r in rows:
        r['inTotals'] = in_totals_by_status[r['status']]
    same_place = Counter()
    for q in reviews:
        kind, state = text(q['review_type']), text(q['status'])
        if kind not in REVIEW_TYPES or state not in REVIEW_STATUS:
            sys.exit(f'13_REVIEW holds a value the builder does not know: {kind!r} / {state!r}')
        if kind not in SAME_PLACE_REVIEWS:
            continue
        row, other = by_id.get(text(q['record_id'])), by_id.get(text(q['related_id']))
        if not row or not other or row is other:
            sys.exit(f'13_REVIEW {text(q["review_id"])}: a same-place review without two listings of 01_PLACES')
        row['sameAs'] = other['key']
        same_place[kind] += 1
    resembles_counted = []
    for r in rows:                                   # after every pair is known
        if r['sameAs'] and r['inTotals'] and by_id[ID_PREFIX + r['sameAs']]['inTotals']:
            r['inTotals'] = False
            resembles_counted.append(r['id'])

    # ---- points: only where the row's province says they are ------------------------------------------------------
    point_notes = {'otherProvince': [], 'outsideCountryBox': []}
    for r in rows:
        if not r['point']:
            continue
        ok = TH_BOX[0] <= r['lon'] <= TH_BOX[2] and TH_BOX[1] <= r['lat'] <= TH_BOX[3]
        if not ok:
            point_notes['outsideCountryBox'].append(r['id'])
        elif r['p'] is None or not in_province(r['p'], r['lon'], r['lat']):
            point_notes['otherProvince'].append(r['id'])
            ok = False
        if not ok:
            r['point'], r['pointLicence'], r['pointRef'] = 0, '', ''
    selected_outside_district = [r['id'] for r in rows if r['point'] and r['d'] is not None and not in_district(r['d'], r['lon'], r['lat'])]
    selected_refs = {}
    for r in rows:
        m = re.search(r'openstreetmap\.org/(node|way|relation)/(\d+)', r['pointRef'])
        if r['point'] and m:
            selected_refs[f'osm:{m[1]}/{m[2]}'] = r['id']

    # The candidates the master records and has not checked.
    cand = Counter()
    per_row = defaultdict(list)
    for q in links:
        rid, gid = text(q['record_id']), text(q['geometry_id'])
        row, geom = by_id.get(rid), geometries.get(gid)
        if not row or not geom:
            sys.exit(f'09_SPATIAL_LINKS: the pair {gid} / {rid} names a listing or a geometry the master does not hold')
        if text(q['relation']) not in CANDIDATE_RELATION or text(q['identity_decision']) not in CANDIDATE_DECISION \
                or text(q['match_method']) not in CANDIDATE_METHOD or truth(q['selected_boundary']) or geom['selected']:
            sys.exit(f'09_SPATIAL_LINKS {gid} / {rid}: a value the builder does not know (the master may have selected a boundary: read the rule again)')
        cand['pairs'] += 1
        if truth(q['admin_conflict']) or text(q['identity_decision']) == 'held_admin_conflict':
            cand['adminConflict'] += 1
            continue
        if geom['lon'] is None or geom['lat'] is None or geom['licence'] != CANDIDATE_LICENCE or not geom['url']:
            sys.exit(f'{gid}: a candidate geometry without a reference point, the open licence or its link')
        if row['p'] is None:
            cand['rowWithoutProvince'] += 1
            continue
        if not (TH_BOX[0] <= geom['lon'] <= TH_BOX[2] and TH_BOX[1] <= geom['lat'] <= TH_BOX[3]) or not in_province(row['p'], geom['lon'], geom['lat']):
            cand['outsideRowProvince'] += 1
            continue
        cand['inRowProvince'] += 1
        per_row[rid].append(gid)
    per_geometry = defaultdict(list)
    for rid, gids in per_row.items():
        for gid in gids:
            per_geometry[gid].append(rid)
    candidate_rows = Counter()
    for rid, gids in per_row.items():
        row = by_id[rid]
        candidate_rows['rowsWithCandidateInProvince'] += 1
        if row['point']:
            candidate_rows['rowAlreadyHasSelectedPoint'] += 1
            continue
        if len(gids) != 1:
            candidate_rows['severalCandidatesForOneRow'] += 1
            continue
        gid = gids[0]
        geom = geometries[gid]
        if len(per_geometry[gid]) != 1:
            candidate_rows['oneGeometryForSeveralRows'] += 1
            continue
        if gid in selected_refs:
            candidate_rows['geometrySelectedForAnotherRow'] += 1
            continue
        if geom['religion'] in OSM_RELIGION_KNOWN and geom['religion'] not in OSM_RELIGION[row['religion']]:
            candidate_rows['religionTagNamesAnother'] += 1
            continue
        if row['d'] is not None and not in_district(row['d'], geom['lon'], geom['lat']):
            candidate_rows['outsideRowDistrict'] += 1
            continue
        candidate_rows['drawn'] += 1
        row.update({'point': CANDIDATE_KINDS[geom['tab']], 'pointLicence': 'odbl', 'lon': geom['lon'], 'lat': geom['lat'],
                    'pointRef': geom['url'], 'pointReadOn': geom['readOn']})

    # ---- points by name (0.2.0): a place of the same name on OpenStreetMap, from the register's tab 25 ---------------
    # A row that has a point keeps it. A row without one takes the tab's point when the tab marks it for the web and
    # the guards of the candidates hold. Nothing here changes what is shown, counted or added into a total.
    before_ids = {r['id'] for r in rows if r['point']}
    before_by_province = Counter(r['p'] for r in rows if r['point'])
    before_by_kind = Counter(POINT_LABELS[r['point']]['id'] for r in rows if r['point'])
    drawn_on = {}                                    # OpenStreetMap element -> the row drawn on it before the tab is read
    for r in rows:
        if r['point'] and element_of(r['pointRef']):
            drawn_on[element_of(r['pointRef'])] = r['id']
    for r in rows:
        r.update({'grounds': '', 'groundsSqm': 0, 'nameMethod': '', 'districtFromPoint': False, 'sub': '', 'subBy': ''})
    code_of_province = lambda r: provinces[r['p']]['code'] if r['p'] is not None else ''
    code_of_district = lambda r: districts[r['d']]['code'] if r['d'] is not None else ''
    elements = Counter(element_of(t['osm_ref']) for t in name_points)
    name_days = sorted({text(t['osm_data_date']) for t in name_points})
    if len(name_days) != 1 or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', name_days[0]):
        sys.exit(f'{NAME_TAB}: osm_data_date must be one day: {name_days}')
    name_stats, name_not_drawn, name_rows = Counter(), defaultdict(list), {}
    kept, grounds_notes = [], defaultdict(list)
    for t in name_points:
        rid = text(t['record_id'])
        row = by_id.get(rid)
        if not row:
            sys.exit(f'{NAME_TAB}: {rid!r} is no listing of 01_PLACES')
        if rid in name_rows:
            sys.exit(f'{NAME_TAB}: {rid} stands twice')
        method, use, feature = text(t['match_method']), text(t['use_on_web']), text(t['osm_feature'])
        for column, value, allowed in (('match_method', method, NAME_METHODS), ('use_on_web', use, NAME_USE), ('osm_feature', feature, NAME_FEATURES),
                                       ('row_had_point', text(t['row_had_point']), NAME_HAD_POINT), ('check_status', text(t['check_status']), NAME_CHECK)):
            if value not in allowed:
                sys.exit(f'{NAME_TAB} {rid}: {column} holds a value the builder does not know: {value!r}')
        lon, lat, element = num(t['longitude']), num(t['latitude']), element_of(t['osm_ref'])
        if lon is None or lat is None or not OSM_ELEMENT.match(text(t['osm_ref'])) or not text(t['license']).startswith(NAME_LICENCE):
            sys.exit(f'{NAME_TAB} {rid}: no coordinates, no OpenStreetMap element or another licence than {NAME_LICENCE!r}')
        if text(t['religion_group']) != row['group']:
            sys.exit(f'{NAME_TAB} {rid}: the tab names another group than the listing’s ({text(t["religion_group"])!r})')
        grounds_ref = text(t['grounds_osm_ref'])
        if grounds_ref and not re.match(r'^https://www\.openstreetmap\.org/(way|relation)/\d+$', grounds_ref):
            sys.exit(f'{NAME_TAB} {rid}: grounds_osm_ref is no OpenStreetMap way or relation')
        name_rows[rid] = t
        name_stats[f'method:{method}'] += 1
        name_stats[f'use:{use}'] += 1
        name_stats[f'feature:{feature}'] += 1
        had = bool(row['point'])
        if had != NAME_HAD_POINT[text(t['row_had_point'])]:
            name_stats['hadPointDisagrees'] += 1
        # is the match one the page uses? the first reason that applies
        reason = ''
        if not NAME_USE[use]:
            reason = 'notMarkedForTheWeb'
        elif row['p'] is None:
            reason = 'rowWithoutProvince'
        elif text(t['province_code']) != code_of_province(row) or text(t['district_code']) != code_of_district(row):
            reason = 'tabNamesAnotherAreaThanTheRow'
        elif not (TH_BOX[0] <= lon <= TH_BOX[2] and TH_BOX[1] <= lat <= TH_BOX[3]) or not in_province(row['p'], lon, lat):
            reason = 'outsideRowProvince'
        elif row['d'] is not None and not in_district(row['d'], lon, lat):
            reason = 'outsideRowDistrict'
        elif text(t['osm_religion']) in OSM_RELIGION_KNOWN and text(t['osm_religion']) not in OSM_RELIGION[row['religion']]:
            reason = 'religionTagNamesAnother'
        elif elements[element] != 1:
            reason = 'oneElementForSeveralRows'
        elif drawn_on.get(element, rid) != rid:
            reason = 'elementDrawnForAnotherRow'
        if had:
            # the row keeps its point; how far the tab's point lies from it is a check of the method
            stated = num(t['distance_from_row_point_m'])
            kept.append({'id': rid, 'stated': stated, 'measured': metres_between((row['lon'], row['lat']), (lon, lat)),
                         'sameElement': element_of(row['pointRef']) == element, 'method': method, 'used': not reason})
            name_stats['rowKeepsItsPoint'] += 1
        elif reason:
            name_not_drawn[reason].append(rid)
        else:
            row.update({'point': NAME_METHODS[method], 'pointLicence': 'odbl', 'lon': lon, 'lat': lat, 'pointRef': public_url(t['osm_ref']),
                        'pointReadOn': name_days[0], 'nameMethod': method})
            if not row['pointRef']:
                sys.exit(f'{NAME_TAB} {rid}: the element has no public link')
            name_stats['drawn'] += 1
            name_stats[f'drawnMethod:{method}'] += 1
            name_stats[f'drawnFeature:{feature}'] += 1
        # the grounds of the place, for a match the page uses
        if grounds_ref:
            outline = grounds.get(element_of(grounds_ref))
            if not outline or abs(outline['sqm'] - (num(t['grounds_sqm']) or 0)) > 1:
                sys.exit(f'{NAME_TAB} {rid}: the outlines file does not hold its grounds, or gives another size')
            name_stats['rowsNamingGrounds'] += 1
            if reason:
                grounds_notes[f'match:{reason}'].append(rid)
            elif outline['sqm'] < GROUNDS_MIN_SQM:
                grounds_notes['smallerThanABuilding'].append(rid)
            elif metres_to_rings(outline['rings'], row['lon'], row['lat']) > NEAR_EDGE_M:
                grounds_notes['awayFromTheRowsPoint'].append(rid)
            else:
                row.update({'grounds': element_of(grounds_ref), 'groundsSqm': outline['sqm']})
    if set(grounds) - {element_of(t['grounds_osm_ref']) for t in name_points if text(t['grounds_osm_ref'])}:
        sys.exit('The outlines file holds grounds no row of the tab names')
    name_by_method = Counter(text(t['match_method']) for t in name_points)
    for key, label in (('rows_in_this_tab', len(name_points)), ('register_rows', len(rows)), ('rows_with_grounds', name_stats['rowsNamingGrounds']),
                       ('grounds_outlines', len(grounds)), *((f'match_{m}', name_by_method.get(m, 0)) for m in NAME_METHODS)):
        if key in name_method and num(name_method[key]) != label:
            sys.exit(f'{NAME_METHOD_TAB}: {key} = {name_method[key]!r}, the tab holds {label}')
    sample_ids = [text(q['record_id']) for q in name_sample]
    if len(set(sample_ids)) != len(sample_ids) or any(i not in name_rows for i in sample_ids):
        sys.exit(f'{NAME_SAMPLE_TAB}: a row twice, or a row that is not in {NAME_TAB}')

    def spread(values):
        """Median, largest and the shares within 100 m and 500 m of a list of distances in metres."""
        v = sorted(values)
        if not v:
            return {'rows': 0}
        within = lambda m: sum(1 for x in v if x <= m)
        return {'rows': len(v), 'medianM': round(v[len(v) // 2] if len(v) % 2 else (v[len(v) // 2 - 1] + v[len(v) // 2]) / 2, 1), 'maxM': round(v[-1], 1),
                'within100M': within(100), 'within500M': within(500), 'shareWithin100M': round(within(100) / len(v), 4), 'shareWithin500M': round(within(500) / len(v), 4)}

    # ---- district by the point, subdistrict by the point or by the exact name ---------------------------------------
    # A point places a row on the map and, with it, in a subdistrict of its district; a row whose master states no
    # district at all takes the district of its point. A point never moves a row out of the district the master
    # states, never speaks against a district label the page cannot read (such a row stays in its province, as
    # before), and changes no total of a province or of the country.
    sub_stats, district_from_point, point_with_unread_label, near_edge = Counter(), [], [], 0
    for r in rows:
        if r['p'] is None:
            sub_stats['noProvince'] += 1
            continue
        province = subdistricts[provinces[r['p']]['abbr']]
        if r['point']:
            at = subdistrict_at(province, r['lon'], r['lat'])
            if not at:
                r['subBy'] = 'outside'
            elif r['d'] is not None and at[0][:4] != districts[r['d']]['code']:
                r['subBy'] = 'conflict'
            elif r['d'] is None and r['districtLabel']:
                r['subBy'] = 'label'
                point_with_unread_label.append({'id': r['id'], 'pointStandsInDistrict': at[0][:4]})
            else:
                near_edge += at[1] > 0
                if r['d'] is None:
                    r['d'] = next(i for i, d in enumerate(districts) if d['code'] == at[0][:4])
                    r['districtFromPoint'] = True
                    district_from_point.append(r['id'])
                r['sub'], r['subBy'] = at[0], 'point'
        elif r['d'] is not None and r['subdistrict']:
            code = province['names'][districts[r['d']]['code']].get(r['subdistrict'])
            if code:
                r['sub'], r['subBy'] = code, 'name'
        sub_stats[{'point': 'byPoint', 'name': 'byExactName', 'conflict': 'pointInAnotherDistrict', 'outside': 'pointOutsideEveryOutline',
                   'label': 'pointButDistrictLabelIsNoOfficialName'}.get(r['subBy'])
                  or ('noPointNoDistrict' if r['d'] is None else 'noPointNoSubdistrictText' if not r['subdistrict'] else 'noPointTextIsNoOfficialName')] += 1
    # what the master's text says about the rows a point places
    point_and_text = Counter()
    for r in rows:
        if r['subBy'] == 'point':
            named = subdistricts[provinces[r['p']]['abbr']]['names'][r['sub'][:4]].get(r['subdistrict']) if r['subdistrict'] else None
            point_and_text['textNamesTheSameSubdistrict' if named == r['sub'] else 'textNamesAnotherSubdistrict' if named else 'textIsNoOfficialName' if r['subdistrict'] else 'noText'] += 1

    def source_family(source_id):
        return source_id if source_id in SOURCES else re.sub(r'-[0-9a-f]{18}$', '', source_id)

    # ---- the files ---------------------------------------------------------------------------------------------
    last = len(provinces)
    order = lambda r: (provinces[r['p']]['code'] if r['p'] is not None else '~', districts[r['d']]['code'] if r['d'] is not None else '~', r['name'], r['key'])
    rows.sort(key=order)
    kinds = [k for k in KINDS if any(r['kind'] == k for r in rows)]
    group_index = {g['id']: i for i, g in enumerate(GROUPS)}
    kind_index = {k: i for i, k in enumerate(kinds)}
    status_index = {s: i for i, s in enumerate(status_ids)}

    # The licence class of a source is what the master records for the rows of that source that it did not include
    # through another source's roster: a row of the 2022 register that the licensed roster also lists keeps the 2022
    # register's own class as its source's class, and carries the roster's licence as a mark of its own (bit 0).
    family_rights = defaultdict(set)
    for r in rows:
        if r['decision'] != 'include' or r['collection'] == 'DRA_CATHOLIC_LEGAL_2024':
            family_rights[source_family(r['sourceId'])].add(r['rights'])
    for fam, classes in family_rights.items():
        if len(classes) != 1:
            sys.exit(f'The master records more than one licence class for the source {fam}: {sorted(classes)}')
    source_keys, source_list = {}, []
    for r in rows:
        fam = source_family(r['sourceId'])
        if fam not in SOURCES:
            sys.exit(f'{r["id"]}: a row from a source the page has no name for: {r["sourceId"]}')
        if fam not in family_rights:
            sys.exit(f'{r["id"]}: no licence class for the source {fam}')
        k = (fam, r['asOf'])
        if k not in source_keys:
            source_keys[k] = len(source_list)
            th, en = as_of_labels(r['asOf'])
            source_list.append({'id': fam, 'th': SOURCES[fam][0], 'en': SOURCES[fam][1], 'asOfTh': th, 'asOfEn': en,
                                'licence': next(iter(family_rights[fam])), 'url': '', 'urls': Counter(), 'rows': 0, 'counted': 0})
        s = source_list[source_keys[k]]
        s['rows'] += 1
        s['counted'] += r['status'] == 'counted'
        s['urls'][r['url']] += 1
        r['s'] = source_keys[k]
    family_url = {}
    for r in rows:
        family_url.setdefault(source_family(r['sourceId']), r['sourceUrl'])
    for s in source_list:                            # the source's page: the one link all its rows share, else the master's link of the source
        common = [u for u, n in s['urls'].items() if n == s['rows'] and u]
        hashed = s['id'] not in sources               # a family of single pages has no page of its own
        s['url'] = family_url.get(s['id'], '') if s['id'] in ADDRESS_NAMED_PAGES else common[0] if common else ('' if hashed else family_url.get(s['id'], ''))
        del s['urls']
    for r in rows:
        fam = source_family(r['sourceId'])
        r['ownUrl'] = r['url'] if r['url'] and r['url'] != source_list[r['s']]['url'] and fam not in ADDRESS_NAMED_PAGES else ''
        if URL_ADDRESS.search(re.sub(r'^https://[^/]+', '', r['ownUrl'])):
            sys.exit(f'{r["id"]}: the link of the row spells a street address; name its source in ADDRESS_NAMED_PAGES')

    operation_index = {o[0]: i for i, o in enumerate(OPERATION_LABELS)}
    place_rows = []
    for r in rows:
        flags = (r['point'] | (operation_index[r['operation']] << 3) | ((1 if r['decision'] == 'include' else 0) << 4) | ((0 if r['inTotals'] else 1) << 5)
                 | ((1 if r['districtFromAddress'] else 0) << 6) | ((1 if r['districtFromPoint'] else 0) << 7) | ((1 if r['grounds'] else 0) << 8))
        row = [r['key'], group_index[r['group']], kind_index[r['kind']], r['name'], -1 if r['p'] is None else r['p'], -1 if r['d'] is None else r['d'],
               r['s'], status_index[r['status']], flags]
        if r['point']:
            row += [round(r['lon'], 6), round(r['lat'], 6)]
        place_rows.append(row)

    counted = [r for r in rows if r['status'] == 'counted']
    waiting = [r for r in rows if r['status'] != 'counted']
    placed = [r for r in rows if r['point']]
    in_totals = [r for r in rows if r['inTotals'] and r['p'] is not None]
    by_status = Counter(r['status'] for r in rows)
    point_kinds = Counter(POINT_LABELS[r['point']]['id'] for r in placed)
    group_counts = lambda rs: {g['id']: sum(1 for r in rs if r['group'] == g['id']) for g in GROUPS}
    family_counts = lambda rs: dict(Counter(source_family(r['sourceId']) for r in rs).most_common())
    summary = {
        'records': len(rows), 'counted': len(counted), 'waiting': len(waiting),
        'byStatus': {s: by_status.get(s, 0) for s in status_ids},
        'withProvince': sum(1 for r in rows if r['p'] is not None), 'withoutProvince': sum(1 for r in rows if r['p'] is None),
        'inAreaTotals': len(in_totals), 'outOfAreaTotals': sum(1 for r in rows if not r['inTotals']),
        'outOfAreaTotalsBy': {'not_additive': by_status.get('not_additive', 0), 'cancelled': by_status.get('cancelled', 0), 'resemblesListingInTotals': len(resembles_counted)},
        'additiveWithoutProvince': sum(1 for r in rows if r['inTotals'] and r['p'] is None),
        'byGroup': group_counts(rows), 'countedByGroup': group_counts(counted), 'inAreaTotalsByGroup': group_counts(in_totals),
        'bySource': family_counts(rows), 'countedBySource': family_counts(counted),
        'byCollection': dict(Counter(r['collection'] for r in rows).most_common()), 'countedByCollection': dict(Counter(r['collection'] for r in counted).most_common()),
        'byKind': dict(Counter(r['kind'] for r in rows).most_common()),
        'waitingByStatusAndGroup': {s: {g: n for g, n in group_counts([r for r in waiting if r['status'] == s]).items() if n} for s in status_ids[1:] if by_status.get(s)},
        'placed': len(placed), 'placedSelected': sum(1 for r in placed if POINT_LABELS[r['point']]['selected']),
        'placedUnselected': sum(1 for r in placed if not POINT_LABELS[r['point']]['selected']),
        'placedBeforeNamePoints': len(before_ids), 'placedByName': sum(1 for r in placed if POINT_LABELS[r['point']].get('byName')),
        'withGrounds': sum(1 for r in rows if r['grounds']),
        'placedByKind': dict(point_kinds), 'placedByGroup': {g: n for g, n in group_counts(placed).items() if n},
        'placedByStatus': dict(Counter(r['status'] for r in placed)),
        'provinces': len({r['p'] for r in rows if r['p'] is not None}),
        'withDistrict': sum(1 for r in rows if r['d'] is not None),
        'districtFromColumn': sum(1 for r in rows if r['d'] is not None and not r['districtFromAddress'] and not r['districtFromPoint']),
        'districtFromAddress': sum(1 for r in rows if r['districtFromAddress']),
        'districtFromPoint': sum(1 for r in rows if r['districtFromPoint']),
        'inSubdistrict': sum(1 for r in rows if r['sub']), 'subdistrictByPoint': sub_stats['byPoint'], 'subdistrictByExactName': sub_stats['byExactName'],
        'notInSubdistrict': sum(1 for r in rows if not r['sub']), 'subdistrictsWithListing': len({r['sub'] for r in rows if r['sub']}),
        'districtNotStated': sum(1 for r in rows if r['p'] is not None and r['d'] is None and not r['districtLabel']),
        'districtLabelNotOfficial': sum(1 for r in rows if r['p'] is not None and r['d'] is None and r['districtLabel']),
        'districts': len({r['d'] for r in rows if r['d'] is not None}),
        'withSubdistrict': sum(1 for r in rows if r['subdistrict']),
        'inMasterPublicCountView': sum(1 for r in rows if r['decision'] == 'include'),
        'byRecordRights': dict(Counter(r['rights'] for r in rows)),
        'byMasterDecision': dict(Counter(r['decision'] for r in rows)),
        'withSameAs': dict(same_place),
    }

    history = table(tabs['24_PLACE_HISTORY_TEMPLES'], '24_PLACE_HISTORY_TEMPLES')
    land = table(tabs['11_HISTORICAL_LAND'], '11_HISTORICAL_LAND')
    as_of_days = sorted({m[0] for r in rows for m in [re.search(r'\d{4}-\d{2}-\d{2}', r['asOf'])] if m})
    count_rule_th = ('ผ่านเกณฑ์นับเมื่อเป็นรายการที่ทะเบียนหรือทำเนียบของแหล่งระบุ ซึ่งทะเบียนวิจัยจัดไว้ในขอบเขตที่ใช้งาน มีจังหวัด '
                     'และไม่ถูกระบุว่าอาจซ้ำกับรายการของแหล่งอื่น รายการที่ยกเลิก รายการที่พักไว้ สถานที่ที่ยังก่อสร้าง กิจกรรมที่ไม่มีสถานที่ประจำ '
                     'และสถานที่ที่รู้จากประกาศเท่านั้น เป็นรายการรอตรวจ ทะเบียนวิจัยยังไม่ได้ยืนยันว่ารายการใดเปิดทำการวันนี้')
    count_rule_en = ('A listing passes the count rule when a source register or directory lists it, the research register keeps it in its '
                     'active scope, it has a province, and it is not flagged as possibly the same place as another source’s listing. Cancelled '
                     'rows, held rows, places under construction, programmes without a fixed premise and places known from a notice only '
                     'wait for a check. The research register has not confirmed any listing as operating today.')
    meta = {
        'dataset': 'CityMETER Temple Thailand', 'datasetTh': 'ศาสนสถาน', 'registryId': REGISTRY_ID, 'productId': PRODUCT_DATASET,
        'idPrefix': ID_PREFIX, 'readOn': a.read_on,
        'asOf': as_of_days[-1] if as_of_days else '', 'sourceDates': sorted({r['asOf'] for r in rows}),
        'grain': 'one listing of the research register (01_PLACES): a place of worship a register or a directory lists — not a field-verified site, and not confirmed as operating today',
        'shown': 'every listing of the research register, at the owner’s request: the listings that pass the count rule and the listings that wait for a check, each with its status',
        'shownTh': 'ทุกรายการในทะเบียนวิจัย ตามที่เจ้าของขอ ทั้งรายการที่ผ่านเกณฑ์นับและรายการรอตรวจ พร้อมสถานะของแต่ละรายการ',
        'countRule': count_rule_en, 'countRuleTh': count_rule_th,
        'countUnit': 'รายการในทะเบียนวิจัย', 'countUnitEn': 'listings in the research register',
        'totalsRule': 'An area total uses every listing with a province except the listings that would count a place twice: rows flagged as possibly the same place as another source’s listing, cancelled duplicates, and a notice-only row that resembles a listing already in the total.',
        'totalsRuleTh': 'ยอดของพื้นที่ใช้ทุกรายการที่มีจังหวัด ยกเว้นรายการที่จะทำให้นับแห่งเดียวกันสองครั้ง คือรายการที่อาจซ้ำกับแหล่งอื่น รายการที่ต้นทางยกเลิก และรายการจากประกาศที่คล้ายกับรายการซึ่งอยู่ในยอดแล้ว',
        'master': {'title': MASTER_TITLE, 'tab': '01_PLACES', 'exportSha256': master_sha, 'exportedOn': a.read_on, 'rows': len(rows)},
        'records': summary['records'], 'counted': summary['counted'], 'waiting': summary['waiting'],
        'withoutProvince': summary['withoutProvince'], 'inAreaTotals': summary['inAreaTotals'], 'outOfAreaTotals': summary['outOfAreaTotals'],
        'placed': summary['placed'], 'placedSelected': summary['placedSelected'], 'placedUnselected': summary['placedUnselected'],
        'placedBy': summary['placedByKind'], 'provinces': summary['provinces'], 'districts': summary['districts'],
        'placedBeforeNamePoints': summary['placedBeforeNamePoints'], 'placedByName': summary['placedByName'], 'withGrounds': summary['withGrounds'],
        'withDistrict': summary['withDistrict'], 'districtFromColumn': summary['districtFromColumn'], 'districtFromAddress': summary['districtFromAddress'],
        'districtFromPoint': summary['districtFromPoint'], 'inSubdistrict': summary['inSubdistrict'], 'subdistrictByPoint': summary['subdistrictByPoint'],
        'subdistrictByExactName': summary['subdistrictByExactName'], 'notInSubdistrict': summary['notInSubdistrict'],
        'namePoints': {
            'tab': NAME_TAB, 'osmDataDate': name_days[0], 'licence': GROUNDS_LICENCE, 'checkStatus': NAME_CHECK[0],
            'rule': 'A place of the same name on OpenStreetMap, alone under that name in the listing’s subdistrict (or, failing that, in its district) both in the register and on the map. Found by a name and an area: nobody has checked these positions place by place.',
            'ruleTh': 'สถานที่ชื่อเดียวกันบนแผนที่ OpenStreetMap ซึ่งมีแห่งเดียวในตำบลหรือแขวงของรายการ (ถ้าไม่พบ ใช้อำเภอหรือเขต) ทั้งในทะเบียนและบนแผนที่ พบจากชื่อและพื้นที่ ยังไม่มีใครตรวจตำแหน่งทีละแห่ง',
            'sample': {'rows': len(name_sample), 'checkedOn': a.sample_checked_on, **sample_verdicts,
                       'reading': 'The sample supports the name and the area of a match, not its position.',
                       'readingTh': 'ผลตรวจตัวอย่างรองรับชื่อและพื้นที่ของการจับคู่ ไม่ได้รองรับตำแหน่ง'},
        },
        'grounds': {
            'schema': GROUNDS_SCHEMA, 'licence': GROUNDS_LICENCE, 'osmDataDate': name_days[0], 'rows': summary['withGrounds'],
            'fileBy': 'the first digit of the province code', 'files': {},
            'note': 'The outline of a place’s grounds as OpenStreetMap maps it: the size of a mapped shape, not the area of a title deed, and no measure of importance.',
            'noteTh': 'บริเวณตามแผนที่ OpenStreetMap ไม่ใช่เนื้อที่ตามเอกสารสิทธิ์',
        },
        'subdistricts': {'outlines': 'CityMETER · Administrative Area, data/subdistricts', 'commit': a.subdistricts_commit, **subdistrict_receipt,
                         'rule': 'A listing with a drawn point stands in the subdistrict its point is in; a listing without one stands in a subdistrict only when the register’s subdistrict text is exactly an official subdistrict name of its own district.'},
        'districtNotStated': summary['districtNotStated'],
        'districtLabelNotOfficial': summary['districtLabelNotOfficial'],
        'masterVerifiedSites': int(sum(num(c['accepted_physical_site_count']) or 0 for c in coverage)),
        'masterOperationVerified': int(sum(num(c['current_operation_verified_count']) or 0 for c in coverage)),
        'rights': {
            'publicCountView': {'records': len(count_view), 'rights': policy.get('rights_status', ''), 'source': public_url(policy.get('rights_source', '')),
                                'deployment': policy.get('public_deployment_status', '')},
            'recordsByMasterDecision': summary['byMasterDecision'],
            'recordsByRights': summary['byRecordRights'],
            'pointsByLicence': dict(Counter(r['pointLicence'] for r in placed)),
            'statement': 'The research register records an explicit open licence for one source only (the 2024 legal roster of Catholic churches). '
                         'For the national temple register it records that the source states no licence, and for every other source that it '
                         'has not assessed the licence: public access is not a reuse permission. Every listing is shown at the owner’s request.',
            'statementTh': 'ทะเบียนวิจัยบันทึกสัญญาอนุญาตแบบเปิดไว้กับแหล่งเดียว คือทะเบียนวัดคาทอลิกตามกฎหมาย ชุดข้อมูล พ.ศ. 2567 '
                           'ทะเบียนวัดของประเทศบันทึกว่าแหล่งไม่ระบุสัญญาอนุญาต และแหล่งอื่นบันทึกว่ายังไม่ได้ตรวจ การเปิดให้เข้าถึงไม่ใช่การอนุญาตให้นำไปใช้ต่อ '
                           'การแสดงทุกรายการเป็นไปตามที่เจ้าของขอ',
        },
        'limitations': [
            'A listing is a row of a register or a directory, not a field-verified place; the research register accepts no row as a verified physical site yet.',
            'No listing is confirmed as operating today.',
            'The sources differ in date and in what they list; the total is a count of listings, not of unique places.',
            'A reference point is a point of the place of the same name, never an entrance; most listings have none, and a point the research register has not checked is marked “position not verified”.',
            'A point found by a name on OpenStreetMap is a match of a name and an area that nobody has checked place by place; it is never a verified position.',
            'The grounds of a place are an outline as OpenStreetMap maps it: its size is not the area of a title deed and says nothing certain about importance or capacity.',
            'The group is the register’s label of the place, never a statement about the people of an area.',
            'Presence of a listing is not attendance, membership or demand.',
        ],
    }
    status_block = [{'id': i, 'th': th, 'en': en, 'shortTh': sth, 'shortEn': sen, 'inTotals': tot, 'rows': by_status.get(i, 0)}
                    for i, th, en, sth, sen, tot in STATUS]
    places_json = {
        'meta': meta, 'groups': [{k: g[k] for k in ('id', 'th', 'en', 'shortTh', 'shortEn')} | {'religions': g['values']} for g in GROUPS],
        'kinds': [{'id': k, 'th': KINDS[k][0], 'en': KINDS[k][1]} for k in kinds],
        'status': status_block,
        'sources': [{k: s[k] for k in ('id', 'th', 'en', 'asOfTh', 'asOfEn', 'licence', 'url', 'rows', 'counted')} for s in source_list],
        'licences': LICENCES, 'operation': [{'id': i, 'th': th, 'en': en} for i, th, en in OPERATION_LABELS],
        'points': POINT_LABELS,
        'fields': ['key', 'g', 'k', 'name', 'p', 'd', 's', 'st', 'f', 'lon', 'lat'],
        'flags': {'point': 'bits 0–2: index into points (0 = none)', 'operation': 'bit 3: index into operation',
                  'publicView': 'bit 4: the master’s own public count view lists the record', 'outOfTotals': 'bit 5: not added into an area total',
                  'districtFromAddress': 'bit 6: the district is read from the address the source wrote (the master’s district column is empty)',
                  'districtFromPoint': 'bit 7: the district is the one the listing’s drawn point stands in (the master states no district at all)',
                  'grounds': 'bit 8: the outline of the place’s grounds is in data/geo/grounds-<first digit of the province code>.json'},
        'rows': place_rows,
    }
    areas_json = {
        'country': {'code': 'TH', 'name': 'ประเทศไทย', 'nameEn': 'Thailand'},
        'provinces': {'fields': ['code', 'abbr', 'name', 'nameEn', 'bbox', 'label'],
                      'rows': [[p['code'], p['abbr'], p['name'], p['nameEn'], p['bbox'], p['label']] for p in provinces]},
        'districts': {'fields': ['code', 'name', 'nameEn', 'p', 'bbox', 'label'],
                      'rows': [[d['code'], d['name'], district_en.get(d['code']) or '', d['p'], d['bbox'], d['label']] for d in districts]},
        'source': {'frames': 'CityMETER base areas as CityMETER · Grocery publishes them (data/areas.json, data/geo)', 'groceryCommit': a.grocery_commit,
                   'englishDistrictNames': 'CityMETER · Hospital data/area-index.json (OpenGISData-Thailand names, CC BY 4.0, DOPA-credited)',
                   'hospitalCommit': a.hospital_commit},
    }
    # A district the family index gives no English name stays Thai on the English page (a name is never translated here).
    districts_without_english = [row[0] for row in areas_json['districts']['rows'] if not row[2]]

    out.mkdir(parents=True, exist_ok=True)
    (out / 'geo').mkdir(exist_ok=True)
    (out / 'p').mkdir(exist_ok=True)
    dump = lambda obj: json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    written = {}

    def write(rel, payload):
        data = payload if isinstance(payload, bytes) else (dump(payload) + '\n').encode('utf-8')
        (out / rel).write_bytes(data)
        written[f'data/{rel}'] = {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

    # The grounds, in files of their own: OpenStreetMap-derived rings with their licence line, by the first digit of
    # the province code, each under GROUNDS_FILE_MAX_BYTES.
    by_region = defaultdict(list)
    for r in rows:
        if r['grounds']:
            by_region[provinces[r['p']]['code'][0]].append(r)
    for region in sorted(by_region):
        rs = sorted(by_region[region], key=lambda r: r['key'])
        rel = f'geo/grounds-{region}.json'
        write(rel, {'schema': GROUNDS_SCHEMA, 'licence': GROUNDS_LICENCE, 'source': 'OpenStreetMap, Geofabrik extract of Thailand', 'osmDataDate': name_days[0],
                    'what': meta['grounds']['note'], 'whatTh': meta['grounds']['noteTh'],
                    'match': 'Matched to a listing by a name and an area; not checked place by place.',
                    'region': region, 'provinces': sorted({provinces[r['p']]['code'] for r in rs}),
                    'fields': ['key', 'osm', 'sqm', 'rings'], 'rings': 'MultiPolygon coordinates, longitude and latitude',
                    'rows': [[r['key'], r['grounds'], r['groundsSqm'], grounds[r['grounds']]['rings']] for r in rs]})
        if written[f'data/{rel}']['bytes'] > GROUNDS_FILE_MAX_BYTES:
            sys.exit(f'{rel} is larger than {GROUNDS_FILE_MAX_BYTES} bytes: split the region')
        meta['grounds']['files'][region] = rel
    if len(by_region) > GROUNDS_MAX_FILES:
        sys.exit('More grounds files than the release may add')
    for stale in sorted((out / 'geo').glob('grounds-*.json')):
        if f'data/geo/{stale.name}' not in written:
            stale.unlink()

    write('places.json', places_json)
    write('areas.json', areas_json)
    write('geo/provinces.json', (grocery / 'data/geo/provinces.json').read_bytes())
    by_province = defaultdict(list)
    for r in rows:
        by_province[last if r['p'] is None else r['p']].append(r)
    # `sub`: the official code of the subdistrict the listing stands in ('' when it stands in none); `subBy`: how —
    # point · name (the master's text is exactly an official name of the district) · conflict (its point stands in
    # another district than the master states) · outside (its point stands in no outline) · label (it has a point,
    # and writes a district label the page cannot read) · '' (no point, no such name).
    detail_fields = ['subdistrict', 'districtLabel', 'url', 'pointRef', 'pointReadOn', 'sameAs', 'sub', 'subBy']

    def detail_of(rs):
        return {r['key']: [r['subdistrict'], r['districtLabel'] if r['d'] is None or r['districtFromPoint'] else '', r['ownUrl'], r['pointRef'],
                           r['pointReadOn'] if r['point'] else '', r['sameAs'], r['sub'], r['subBy']]
                for r in rs}
    for i, p in enumerate(provinces):
        write(f'p/{p["code"]}.json', {'province': p['code'], 'districts': province_districts[i],
                                     'detail': {'fields': detail_fields, 'rows': detail_of(by_province.get(i, []))}})
    write(f'p/{NO_PROVINCE_FILE}.json', {'province': '', 'districts': [], 'detail': {'fields': detail_fields, 'rows': detail_of(by_province.get(last, []))}})

    def year_of(period):
        m = re.match(r'^(\d{1,4})', text(period))
        return int(m[1]) if m else None
    report = {
        'builtOn': built_on, 'masterReadOn': a.read_on, 'masterExportSha256': master_sha, 'masterRows': len(rows),
        'inputs': {'grocery': a.grocery_commit, 'hospital': a.hospital_commit, 'provinceFramesSha256': sha256_file(grocery / 'data/geo/provinces.json'),
                   'areasSha256': sha256_file(grocery / 'data/areas.json'), 'areaIndexSha256': sha256_file(hospital / 'data/area-index.json'),
                   'namePointsWorkbookSha256': name_sha, 'groundsOutlinesSha256': grounds_sha,
                   'administrativeArea': a.subdistricts_commit, 'subdistricts': subdistrict_receipt},
        'summary': summary,
        'masterCoverage': {text(c['coverage_id']): {'researchRecords': num(c['research_record_count']), 'acceptedPhysicalSites': num(c['accepted_physical_site_count']),
                                                   'operationVerified': num(c['current_operation_verified_count'])} for c in coverage},
        'rightsProfile': {religion: dict(sorted(c.items())) for religion, c in sorted(profile.items(), key=lambda t: -t[1]['rows'])},
        'masterPublicView': {'records': len(count_view), 'rights': policy.get('rights_status', ''), 'eligible': policy.get('public_release_eligible_count', ''),
                             'masterRecordsDecided': policy.get('source_master_records_decided', ''),
                             'registerRowsHeld': policy.get('nob_source_records', ''), 'registerRowsEligible': policy.get('nob_public_eligible', ''),
                             'deployment': policy.get('public_deployment_status', '')},
        'withheld': {'rows': 0, 'note': 'The master marks no source as closed to outside use and excludes no row for a non-commercial licence condition: its decisions are '
                                        'include (open licence), hold (licence not specified) and exclude (outside the licensed roster, licence not assessed).'},
        'points': {'selectedByMaster': sum(1 for r in places if text(r['geometry_status']) in POINT_STATUS),
                   'selectedNotDrawn': point_notes, 'selectedOutsideRowDistrict': selected_outside_district,
                   'candidatePairs': dict(cand), 'candidateRows': dict(candidate_rows),
                   'drawn': summary['placed'], 'drawnSelected': summary['placedSelected'], 'drawnUnselected': summary['placedUnselected'],
                   'drawnByKind': summary['placedByKind'],
                   # before the register's tab of name points is read (the rule of 0.1.2), and after
                   'before': {'drawn': len(before_ids), 'byKind': dict(before_by_kind)},
                   'drawnByName': summary['placedByName'],
                   'drawnByClass': {'selectedByTheRegister': summary['placedSelected'],
                                    'recordedByTheRegisterNotChecked': sum(1 for r in placed if r['point'] in CANDIDATE_KINDS.values()),
                                    'foundByNameNotChecked': summary['placedByName']},
                   'byProvince': [[p_['code'], p_['name'], before_by_province.get(i, 0), sum(1 for r in placed if r['p'] == i)] for i, p_ in enumerate(provinces)],
                   'largestChanges': [[provinces[i]['code'], provinces[i]['name'], before_by_province.get(i, 0), n]
                                      for i, n in sorted(Counter(r['p'] for r in placed).items(), key=lambda t: (-(t[1] - before_by_province.get(t[0], 0)), provinces[t[0]]['code']))[:10]]},
        'namePoints': {
            'workbook': {'sha256': name_sha, 'tabs': [NAME_TAB, NAME_METHOD_TAB, NAME_SAMPLE_TAB], 'rows': len(name_points), 'methodRows': len(name_method), 'sampleRows': len(name_sample)},
            'osmDataDate': name_days[0], 'osmDataDateUtc': text(name_method.get('osm_data_date_utc')), 'extractSha256First12': text(name_method.get('file_sha256_first12')),
            'licence': NAME_LICENCE, 'checkStatus': NAME_CHECK[0],
            'byMethod': {m: name_stats[f'method:{m}'] for m in NAME_METHODS}, 'byUseOnWeb': {u: name_stats[f'use:{u}'] for u in NAME_USE},
            'byFeature': {f: name_stats[f'feature:{f}'] for f in NAME_FEATURES},
            'rowsThatKeepTheirPoint': name_stats['rowKeepsItsPoint'], 'rowsWithoutAPointBefore': len(name_points) - name_stats['rowKeepsItsPoint'],
            'hadPointDisagrees': name_stats['hadPointDisagrees'],
            'drawn': name_stats['drawn'],
            'drawnByKind': {POINT_LABELS[k]['id']: sum(1 for r in rows if r['point'] == k) for k in sorted(set(NAME_METHODS.values()))},
            'drawnByMethod': {m: name_stats[f'drawnMethod:{m}'] for m in NAME_METHODS}, 'drawnByFeature': {f: name_stats[f'drawnFeature:{f}'] for f in NAME_FEATURES},
            'drawnByGroup': {g: n for g, n in group_counts([r for r in rows if r['nameMethod']]).items() if n},
            'drawnByStatus': dict(Counter(r['status'] for r in rows if r['nameMethod'])),
            'drawnOutOfAreaTotals': sum(1 for r in rows if r['nameMethod'] and not r['inTotals']),
            'notDrawn': {k: len(v) for k, v in sorted(name_not_drawn.items())}, 'notDrawnIds': {k: v for k, v in sorted(name_not_drawn.items())},
            # the rows that keep their own point: how far the tab's point lies from it (the tab's own column, and measured here)
            'agreementWithPointsTheRowsKeep': {'statedByTheTab': spread([k['stated'] for k in kept if k['stated'] is not None]),
                                               'measuredHere': spread([k['measured'] for k in kept]),
                                               'withoutAStatedDistance': sum(1 for k in kept if k['stated'] is None),
                                               'sameOsmElement': sum(1 for k in kept if k['sameElement']), 'matchUsedForGrounds': sum(1 for k in kept if k['used']),
                                               'note': 'Most of the points the rows keep come from OpenStreetMap too: the agreement says the name rule picks the same place, it is no independent evidence.'},
            'sampleCheck': {'tab': NAME_SAMPLE_TAB, 'rows': len(name_sample), 'byMethod': dict(Counter(text(q['match_method']) for q in name_sample)),
                            'rowsThePageUses': sum(1 for i in sample_ids if i not in {x for v in name_not_drawn.values() for x in v}),
                            'verdicts': sample_verdicts, 'checkedOn': a.sample_checked_on,
                            'verdictsFrom': 'given to the build (--sample-verdicts); the workbook holds the sample without its verdicts, and the evidence links are not published',
                            'reading': 'The sample supports the name and the area of a match, not its position.'},
        },
        'grounds': {
            'outlinesSha256': grounds_sha, 'outlines': len(grounds), 'rowsNamingGrounds': name_stats['rowsNamingGrounds'], 'published': summary['withGrounds'],
            'publishedOnRowsThatKeepTheirPoint': sum(1 for r in rows if r['grounds'] and not r['nameMethod']),
            'publishedOnRowsDrawnByName': sum(1 for r in rows if r['grounds'] and r['nameMethod']),
            'notPublished': {k: len(v) for k, v in sorted(grounds_notes.items())}, 'notPublishedIds': {k: v for k, v in sorted(grounds_notes.items())},
            'minSqm': GROUNDS_MIN_SQM, 'licence': GROUNDS_LICENCE,
            'sqm': (lambda v: {'smallest': v[0], 'median': v[len(v) // 2], 'largest': v[-1], 'under1600': sum(1 for x in v if x < 1600)} if v else {})(sorted(r['groundsSqm'] for r in rows if r['grounds'])),
            'files': {rel: written[f'data/{rel}']['bytes'] for rel in meta['grounds']['files'].values()},
            'byGroup': {g: n for g, n in group_counts([r for r in rows if r['grounds']]).items() if n},
        },
        'subdistricts': {
            'outlines': 'CityMETER · Administrative Area, data/subdistricts', 'administrativeAreaCommit': a.subdistricts_commit, **subdistrict_receipt,
            'rows': len(rows), 'inSubdistrict': summary['inSubdistrict'], 'by': {k: sub_stats[k] for k in ('byPoint', 'byExactName')},
            'notInSubdistrict': {k: sub_stats[k] for k in ('pointInAnotherDistrict', 'pointOutsideEveryOutline', 'pointButDistrictLabelIsNoOfficialName',
                                                             'noPointNoSubdistrictText', 'noPointTextIsNoOfficialName', 'noPointNoDistrict', 'noProvince')},
            'pointWithin150mOutsideAnOutline': int(near_edge), 'whatTheTextSaysOfRowsAPointPlaces': dict(point_and_text),
            'districtFromPoint': district_from_point, 'pointButDistrictLabelIsNoOfficialName': point_with_unread_label,
            'subdistrictsWithListing': summary['subdistrictsWithListing'],
            'inDistrict': summary['withDistrict'], 'notInDistrict': summary['records'] - summary['withDistrict'],
        },
        'outOfAreaTotals': {'resemblesListingInTotals': resembles_counted},
        'districtReadFromAddress': {'rowsWithEmptyDistrictColumn': sum(address_districts.values()), **dict(address_districts),
                                    'rule': 'exactly one official district of the row’s province named after อำเภอ / อ. / เขต, official spelling; the address is not published'},
        'districtLabelsNotOfficial': {'rows': sum(unmatched_districts.values()), 'labels': len(unmatched_districts),
                                      'top': [[p, d, n] for (p, d), n in unmatched_districts.most_common(40)]},
        'provinceLabelsUnknown': {k.split(':', 1)[1]: v for k, v in stats.items() if k.startswith('provinceLabelUnknown:')},
        'districtsWithoutEnglishName': districts_without_english,
        'notInThisRelease': {
            'placeHistory': {'tab': '24_PLACE_HISTORY_TEMPLES', 'rows': len(history),
                             'byMeasureAndPeriodType': {f'{m} · {t}': n for (m, t), n in Counter((text(h['measure']), text(h['period_type'])) for h in history).most_common()},
                             'datedBefore1000CE': sum(1 for h in history if (y := year_of(h['period'])) is not None and y < 1000),
                             'earliestYear': min(y for h in history if (y := year_of(h['period'])) is not None),
                             'places': len({text(h['citymeter_id']) for h in history})},
            'abandonedTempleLandRegister': {'tab': '11_HISTORICAL_LAND', 'rows': len(land)},
        },
        'files': written,
    }
    write('build-report.json', report)
    print(json.dumps({'rows': len(rows), 'counted': summary['counted'], 'waiting': summary['waiting'], 'byStatus': summary['byStatus'],
                      'withoutProvince': summary['withoutProvince'], 'inAreaTotals': summary['inAreaTotals'], 'outOfAreaTotals': summary['outOfAreaTotals'],
                      'placed': summary['placed'], 'placedByKind': summary['placedByKind'], 'candidatePairs': dict(cand), 'candidateRows': dict(candidate_rows),
                      'placedBefore': len(before_ids), 'byName': report['namePoints']['drawn'], 'notDrawn': report['namePoints']['notDrawn'],
                      'grounds': report['grounds']['published'], 'groundsNot': report['grounds']['notPublished'], 'groundsFiles': report['grounds']['files'],
                      'subdistricts': {k: report['subdistricts'][k] for k in ('inSubdistrict', 'by', 'notInSubdistrict', 'districtFromPoint', 'pointButDistrictLabelIsNoOfficialName')},
                      'bytes': {k: v['bytes'] for k, v in written.items() if '/p/' not in k},
                      'provinceFiles': sum(1 for k in written if '/p/' in k), 'provinceBytes': sum(v['bytes'] for k, v in written.items() if '/p/' in k)},
                     ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
