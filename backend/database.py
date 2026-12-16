from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import mysql.connector
from mysql.connector import Error
import base64
import json
import re
import requests
from datetime import datetime

app = FastAPI(title="Smart_Traffic_Violation")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_CONFIG = {
    "host": "localhost",
    "user": "root",
    "password": "Junayed@0458",
    "database": "smart_traffic_violation"
}

def get_connection():
    return mysql.connector.connect(**DB_CONFIG)

class VehicleItem(BaseModel):
    vehicleNo: str
    vehicleType: str
    brand: str
    model: str
    colour: str

class DriverRegistration(BaseModel):
    driverId: str
    name: str
    dob: Optional[str] = None
    gender: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    licenseNo: str
    licenseExpiry: Optional[str] = None
    vehicles: List[VehicleItem]

class ViolationTypeItem(BaseModel):
    name: str
    description: Optional[str] = ""
    fineAmount: float
    penaltyPoints: Optional[int] = 0

class ViolationCreate(BaseModel):
    vehicleNo: str
    licenseNo: Optional[str] = None
    violationTypeId: int
    fineAmount: float
    date: Optional[str] = None
    location: Optional[str] = "Main City Junction / CCTV"

@app.get("/api/drivers")
def show_database():
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        
        query = """
        SELECT 
            Drivers.Driver_id,
            Drivers.Driver_name,
            Drivers.Date_of_birth,
            Drivers.Gender,
            Drivers.Phone,
            Drivers.Address,
            License.License_no,
            License.license_expiry,
            Vehicles.Vehicle_no,
            Vehicles.Vehicle_type,
            Vehicles.Brand,
            Vehicles.Model,
            Vehicles.Colour
        FROM Drivers
        LEFT JOIN License ON Drivers.Driver_id = License.Driver_id
        LEFT JOIN Vehicles ON Drivers.Driver_id = Vehicles.Driver_id
        ORDER BY Drivers.Driver_id DESC;
        """
        cursor.execute(query)
        rows = cursor.fetchall()
        cursor.close()
        conn.close()

        records_map = {}
        for row in rows:
            d_id = row["Driver_id"]
            if d_id not in records_map:
                records_map[d_id] = {
                    "Driver_id": d_id,
                    "Driver_name": row["Driver_name"],
                    "Date_of_birth": str(row["Date_of_birth"]) if row["Date_of_birth"] else "N/A",
                    "Gender": row["Gender"] or "N/A",
                    "Phone": row["Phone"] or "N/A",
                    "Address": row["Address"] or "N/A",
                    "License_no": row["License_no"] or "N/A",
                    "license_expiry": str(row["license_expiry"]) if row["license_expiry"] else "N/A",
                    "Vehicles": []
                }
            
            if row["Vehicle_no"]:
                already_exists = any(v["Vehicle_no"] == row["Vehicle_no"] for v in records_map[d_id]["Vehicles"])
                if not already_exists:
                    records_map[d_id]["Vehicles"].append({
                        "Vehicle_no": row["Vehicle_no"],
                        "Vehicle_type": row["Vehicle_type"],
                        "Brand": row["Brand"],
                        "Model": row["Model"],
                        "Colour": row["Colour"]
                    })

        return list(records_map.values())
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/drivers")
def add_driver(record: DriverRegistration):
    try:
        conn = get_connection()
        cursor = conn.cursor()

        cursor.execute("""
            INSERT INTO Drivers (Driver_id, Driver_name, Date_of_birth, Gender, Phone, Address)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE 
                Driver_name = VALUES(Driver_name),
                Date_of_birth = VALUES(Date_of_birth),
                Gender = VALUES(Gender),
                Phone = VALUES(Phone),
                Address = VALUES(Address);
        """, (
            record.driverId,
            record.name,
            record.dob if record.dob else None,
            record.gender,
            record.phone,
            record.address
        ))

        cursor.execute("""
            INSERT INTO License (License_no, Driver_id, license_expiry)
            VALUES (%s, %s, %s)
            ON DUPLICATE KEY UPDATE 
                Driver_id = VALUES(Driver_id),
                license_expiry = VALUES(license_expiry);
        """, (
            record.licenseNo,
            record.driverId,
            record.licenseExpiry if record.licenseExpiry else None
        ))

        for veh in record.vehicles:
            cursor.execute("""
                INSERT INTO Vehicles (Vehicle_no, Driver_id, Vehicle_type, Brand, Model, Colour)
                VALUES (%s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    Driver_id = VALUES(Driver_id),
                    Vehicle_type = VALUES(Vehicle_type),
                    Brand = VALUES(Brand),
                    Model = VALUES(Model),
                    Colour = VALUES(Colour);
            """, (
                veh.vehicleNo,
                record.driverId,
                veh.vehicleType,
                veh.brand,
                veh.model,
                veh.colour
            ))

        conn.commit()
        cursor.close()
        conn.close()

        return {"status": "success", "message": f"Driver {record.name} saved successfully"}
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/lookup/by-vehicle")
def lookup_by_vehicle(vehicle_no: str):
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        query = """
        SELECT License.License_no, Drivers.Driver_name
        FROM Vehicles
        JOIN License ON Vehicles.Driver_id = License.Driver_id
        JOIN Drivers ON Vehicles.Driver_id = Drivers.Driver_id
        WHERE REPLACE(UPPER(Vehicles.Vehicle_no), ' ', '') = REPLACE(UPPER(%s), ' ', '')
        LIMIT 1;
        """
        cursor.execute(query, (vehicle_no.strip(),))
        result = cursor.fetchone()
        cursor.close()
        conn.close()

        if result:
            return {"found": True, "licenseNo": result["License_no"], "driverName": result["Driver_name"]}
        return {"found": False, "message": "No license found"}
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/lookup/by-license")
def lookup_by_license(license_no: str):
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        query = """
        SELECT Vehicles.Vehicle_no, Drivers.Driver_name
        FROM License
        JOIN Vehicles ON License.Driver_id = Vehicles.Driver_id
        JOIN Drivers ON License.Driver_id = Drivers.Driver_id
        WHERE REPLACE(UPPER(License.License_no), ' ', '') = REPLACE(UPPER(%s), ' ', '')
        ORDER BY Vehicles.Vehicle_no ASC;
        """
        cursor.execute(query, (license_no.strip(),))
        results = cursor.fetchall()
        cursor.close()
        conn.close()

        if results and len(results) > 0:
            return {"found": True, "vehicleNo": results[0]["Vehicle_no"], "totalVehicles": len(results), "driverName": results[0]["Driver_name"]}
        return {"found": False, "message": "No vehicle found"}
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/extract-plate")
async def extract_license_plate(file: UploadFile = File(...)):
    try:
        contents = await file.read()
        image_b64 = base64.b64encode(contents).decode("utf-8")

        prompt = (
            "You are an ANPR (Automatic Number Plate Recognition) system. "
            "Read the vehicle registration plate from this image. "
            "Return strictly a JSON object with this key: "
            '{"plate_number": "PLATE_STRING"}. '
            "Do not include explanation, greetings, or reasoning."
        )

        response = requests.post(
            "http://localhost:11434/api/generate",
            json={
                "model": "gemma3:4b",
                "prompt": prompt,
                "images": [image_b64],
                "stream": False,
                "format": "json"
            },
            timeout=60
        )

        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=f"Ollama error: {response.text}")

        raw_output = response.json().get("response", "").strip()

        plate_val = ""
        try:
            parsed = json.loads(raw_output)
            plate_val = parsed.get("plate_number", "")
        except json.JSONDecodeError:
            match = re.search(r'["\']plate_number["\']\s*:\s*["\']([^"\']+)["\']', raw_output)
            plate_val = match.group(1) if match else raw_output

        clean_plate = re.sub(r'[^A-Za-z0-9]', '', plate_val).upper()
        if not clean_plate:
            raise HTTPException(status_code=422, detail="Gemma could not read a plate from this image.")

        return {"plate_number": clean_plate}
    except HTTPException:
        raise
    except requests.exceptions.ConnectionError:
        raise HTTPException(status_code=503, detail="Ollama is not running. Make sure Ollama is active on your PC.")
    except requests.exceptions.Timeout:
        raise HTTPException(status_code=504, detail="Ollama request timed out. Try a smaller image or check the model server.")
    except requests.exceptions.RequestException as e:
        raise HTTPException(status_code=502, detail=f"Ollama request failed: {e}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/violation-types")
def get_violation_types():
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT Violation_type_id, Violation_name, Description, Fine_amount, Penalty_points
            FROM Violation_Types
            ORDER BY Violation_type_id ASC;
        """)
        types_list = cursor.fetchall()
        cursor.close()
        conn.close()

        for t in types_list:
            t["Fine_amount"] = float(t["Fine_amount"])

        return types_list
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/violation-types")
def add_violation_type(item: ViolationTypeItem):
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT COALESCE(MAX(Violation_type_id), 0) + 1 AS next_id FROM Violation_Types;")
        next_id = cursor.fetchone()["next_id"]

        cursor.execute("""
            INSERT INTO Violation_Types (Violation_type_id, Violation_name, Description, Fine_amount, Penalty_points)
            VALUES (%s, %s, %s, %s, %s);
        """, (next_id, item.name.strip(), item.description.strip() if item.description else "", item.fineAmount, item.penaltyPoints or 0))

        conn.commit()
        cursor.close()
        conn.close()

        return {"status": "success", "message": f"Violation '{item.name}' added successfully", "id": next_id}
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/violations")
def get_violations(limit: Optional[int] = None):
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)

        query = """
        SELECT 
            v.Violation_id,
            v.Driver_id,
            v.Vehicle_no,
            v.Violation_date,
            v.Location,
            v.Fine_amount,
            v.Status,
            vt.Violation_name,
            vt.Penalty_points,
            d.Driver_name,
            d.Phone,
            l.License_no
        FROM Violations v
        LEFT JOIN Violation_Types vt ON v.Violation_type_id = vt.Violation_type_id
        LEFT JOIN Drivers d ON v.Driver_id = d.Driver_id
        LEFT JOIN License l ON d.Driver_id = l.Driver_id
        ORDER BY v.Violation_id DESC
        """
        if limit:
            query += f" LIMIT {int(limit)}"

        cursor.execute(query)
        rows = cursor.fetchall()
        cursor.close()
        conn.close()

        for r in rows:
            r["Fine_amount"] = float(r["Fine_amount"])
            r["Violation_date"] = r["Violation_date"].strftime("%d %b %Y, %I:%M %p") if r["Violation_date"] else "N/A"
            r["Driver_name"] = r["Driver_name"] or "Unknown Driver"
            r["License_no"] = r["License_no"] or "N/A"
            r["Status"] = r["Status"] or "Pending"

        return rows
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/violations")
def create_violation(v: ViolationCreate):
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)

        clean_veh = v.vehicleNo.strip().upper()
        clean_lic = v.licenseNo.strip().upper() if v.licenseNo else None

        driver_id = None
        if clean_veh:
            cursor.execute("SELECT Driver_id FROM Vehicles WHERE REPLACE(UPPER(Vehicle_no), ' ', '') = REPLACE(UPPER(%s), ' ', '') LIMIT 1;", (clean_veh,))
            res = cursor.fetchone()
            if res:
                driver_id = res["Driver_id"]

        if not driver_id and clean_lic:
            cursor.execute("SELECT Driver_id FROM License WHERE REPLACE(UPPER(License_no), ' ', '') = REPLACE(UPPER(%s), ' ', '') LIMIT 1;", (clean_lic,))
            res = cursor.fetchone()
            if res:
                driver_id = res["Driver_id"]

        if not driver_id:
            driver_id = f"D-AUTO-{clean_veh[-4:] if len(clean_veh) >= 4 else '001'}"
            cursor.execute("""
                INSERT INTO Drivers (Driver_id, Driver_name, Gender, Phone, Address)
                VALUES (%s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE Driver_id = Driver_id;
            """, (driver_id, "Unregistered Driver", "N/A", "N/A", "N/A"))

        cursor.execute("""
            INSERT INTO Vehicles (Vehicle_no, Driver_id, Vehicle_type, Brand, Model, Colour)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE Vehicle_no = Vehicle_no;
        """, (clean_veh, driver_id, "Vehicle", "Unknown", "Unknown", "Unknown"))

        vio_datetime = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        cursor.execute("""
            INSERT INTO Violations (Driver_id, Vehicle_no, Violation_type_id, Violation_date, Location, Fine_amount, Status)
            VALUES (%s, %s, %s, %s, %s, %s, 'Pending');
        """, (driver_id, clean_veh, v.violationTypeId, vio_datetime, v.location, v.fineAmount))

        conn.commit()
        new_id = cursor.lastrowid
        cursor.close()
        conn.close()

        return {"status": "success", "violation_id": new_id, "message": "Violation recorded successfully"}
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/drivers/{driver_id}/details")
def get_driver_full_details(driver_id: str):
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("""
            SELECT d.Driver_id, d.Driver_name, d.Date_of_birth, d.Gender, d.Phone, d.Address,
                   l.License_no, l.license_expiry
            FROM Drivers d
            LEFT JOIN License l ON d.Driver_id = l.Driver_id
            WHERE d.Driver_id = %s LIMIT 1;
        """, (driver_id,))
        driver = cursor.fetchone()

        if not driver:
            cursor.close()
            conn.close()
            raise HTTPException(status_code=404, detail="Driver not found")

        cursor.execute("""
            SELECT Vehicle_no, Vehicle_type, Brand, Model, Colour 
            FROM Vehicles WHERE Driver_id = %s;
        """, (driver_id,))
        vehicles = cursor.fetchall()

        cursor.execute("""
            SELECT 
                COUNT(v.Violation_id) AS total_violations,
                COALESCE(SUM(v.Fine_amount), 0) AS total_fines,
                COALESCE(SUM(vt.Penalty_points), 0) AS total_deducted_points
            FROM Violations v
            LEFT JOIN Violation_Types vt ON v.Violation_type_id = vt.Violation_type_id
            WHERE v.Driver_id = %s;
        """, (driver_id,))
        stats = cursor.fetchone()

        cursor.close()
        conn.close()

        total_deducted = int(stats["total_deducted_points"] or 0)
        remaining_points = max(0, 100 - total_deducted)

        return {
            "driver": driver,
            "vehicles": vehicles,
            "stats": {
                "total_violations": stats["total_violations"],
                "total_fines": float(stats["total_fines"]),
                "penalty_points_deducted": total_deducted,
                "remaining_points": remaining_points
            }
        }
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

class AccidentCreate(BaseModel):
    vehicleNo: str
    licenseNo: Optional[str] = None
    accidentDate: Optional[str] = None
    location: str
    accidentType: Optional[str] = "Collision"
    severity: Optional[str] = "Moderate"
    vehiclesInvolved: Optional[int] = 1
    injuries: Optional[int] = 0
    deaths: Optional[int] = 0
    description: Optional[str] = ""

@app.get("/api/accidents")
def get_accidents(limit: Optional[int] = None):
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)

        query = """
        SELECT 
            a.Accident_id,
            a.Driver_id,
            a.Vehicle_no,
            a.Accident_date,
            a.Location,
            a.Accident_type,
            a.Severity,
            a.Vehicles_involved,
            a.Injuries,
            a.Deaths,
            a.Description,
            COALESCE(d.Driver_name, 'Unregistered Driver') AS Driver_name,
            COALESCE(d.Phone, 'N/A') AS Phone,
            COALESCE(l.License_no, 'N/A') AS License_no
        FROM Accidents a
        LEFT JOIN Drivers d ON a.Driver_id = d.Driver_id
        LEFT JOIN License l ON a.Driver_id = l.Driver_id
        ORDER BY a.Accident_id DESC
        """
        if limit:
            query += f" LIMIT {int(limit)}"

        cursor.execute(query)
        rows = cursor.fetchall()
        cursor.close()
        conn.close()

        for r in rows:
            r["Accident_date"] = r["Accident_date"].strftime("%d %b %Y, %I:%M %p") if r["Accident_date"] else "N/A"
            r["Severity"] = r["Severity"] or "Moderate"
            r["Accident_type"] = r["Accident_type"] or "Collision"

        return rows
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/accidents")
def create_accident(acc: AccidentCreate):
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)

        clean_veh = acc.vehicleNo.strip().upper()

        cursor.execute(
            "SELECT Driver_id FROM Vehicles WHERE REPLACE(UPPER(Vehicle_no), ' ', '') = REPLACE(UPPER(%s), ' ', '') LIMIT 1;",
            (clean_veh,)
        )
        veh_row = cursor.fetchone()

        if not veh_row:
            cursor.close()
            conn.close()
            raise HTTPException(
                status_code=400,
                detail=f"Vehicle '{clean_veh}' is not found in database. Please register the vehicle first."
            )

        driver_id = veh_row["Driver_id"]

        parsed_datetime = datetime.now()
        if acc.accidentDate:
            try:
                parsed_datetime = datetime.strptime(acc.accidentDate.strip(), "%d %b %Y")
            except Exception:
                try:
                    parsed_datetime = datetime.strptime(acc.accidentDate.strip(), "%Y-%m-%d")
                except Exception:
                    parsed_datetime = datetime.now()

        acc_datetime_str = parsed_datetime.strftime("%Y-%m-%d %H:%M:%S")

        cursor.execute("""
            INSERT INTO Accidents (
                Driver_id, Vehicle_no, Accident_date, Location,
                Accident_type, Severity, Vehicles_involved, Injuries, Deaths, Description
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s);
        """, (
            driver_id,
            clean_veh,
            acc_datetime_str,
            acc.location.strip(),
            acc.accidentType or "Collision",
            acc.severity or "Moderate",
            acc.vehiclesInvolved or 1,
            acc.injuries or 0,
            acc.deaths or 0,
            acc.description or ""
        ))

        conn.commit()
        new_id = cursor.lastrowid
        cursor.close()
        conn.close()

        return {"status": "success", "accident_id": new_id, "message": "Accident logged successfully"}
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

class ReportCreate(BaseModel):
    location: str
    reportDate: Optional[str] = None
    riskLevel: Optional[str] = "Medium"
    violationCount: Optional[int] = 0
    accidentCount: Optional[int] = 0
    recommendation: Optional[str] = ""

@app.get("/api/reports")
def get_reports():
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT 
                Report_id,
                Location,
                Report_date,
                Risk_level,
                Violation_count,
                Accident_count,
                Recommendation
            FROM Road_Safety_Reports
            ORDER BY Report_id DESC;
        """)
        rows = cursor.fetchall()
        cursor.close()
        conn.close()

        for r in rows:
            r["Report_date"] = str(r["Report_date"]) if r["Report_date"] else "N/A"
            r["Risk_level"] = r["Risk_level"] or "Medium"
            r["Recommendation"] = r["Recommendation"] or "No remarks provided."

        return rows
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/reports")
def create_report(rep: ReportCreate):
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)

        clean_loc = rep.location.strip()
        if not clean_loc:
            raise HTTPException(status_code=400, detail="Location is mandatory.")

        rep_date_str = datetime.now().strftime("%Y-%m-%d")
        if rep.reportDate:
            try:
                rep_date_str = datetime.strptime(rep.reportDate.strip(), "%Y-%m-%d").strftime("%Y-%m-%d")
            except Exception:
                pass

        cursor.execute("""
            INSERT INTO Road_Safety_Reports (
                Location, Report_date, Risk_level,
                Violation_count, Accident_count, Recommendation
            )
            VALUES (%s, %s, %s, %s, %s, %s);
        """, (
            clean_loc,
            rep_date_str,
            rep.riskLevel or "Medium",
            rep.violationCount or 0,
            rep.accidentCount or 0,
            (rep.recommendation or "")[:255]
        ))

        conn.commit()
        new_id = cursor.lastrowid
        cursor.close()
        conn.close()

        return {
            "status": "success",
            "report_id": new_id,
            "message": "Report saved successfully"
        }
    except Error as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("database:app", host="127.0.0.1", port=8000, reload=True)
