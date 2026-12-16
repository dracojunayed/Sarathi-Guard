create database smart_traffic_violation;

use smart_traffic_violation;

create table Drivers(
Driver_id varchar(10) primary key,
Driver_name varchar(100),
Date_of_birth date,
Gender char(1) check (Gender in ('M','F')),
Phone bigint,
Address varchar(100)
);
create table License(
License_no varchar(30) primary key,
license_expiry date,
Driver_id varchar(10),
foreign key (Driver_id) references Drivers(Driver_id)
on update cascade
on delete cascade
);
create table Vehicles(
Vehicle_no varchar(30) primary key,
Driver_id varchar(10),
Vehicle_type varchar(20),
Brand varchar(20),
Model varchar(20),
Colour varchar(20),
foreign key (Driver_id) references Drivers(Driver_id)
on update cascade
on delete cascade
);

CREATE TABLE Violation_Types(
Violation_type_id int primary key,
Violation_name varchar(100) not null,
Description varchar(200),
Fine_amount decimal(10,2) not null,
Penalty_points int default 0
);

create table Violations(
Violation_id int primary key auto_increment,
Driver_id varchar(10) not null,
Vehicle_no varchar(30) not null,
Violation_type_id int not null,
Violation_date datetime not null,
Location varchar(150),
Fine_amount decimal(10,2) not null,
Status varchar(20) default 'Pending',
foreign key (driver_id) references drivers(driver_id)
on update cascade,
foreign key (Vehicle_no) references vehicles(Vehicle_no)
on update cascade,
foreign key (violation_type_id) references violation_types(violation_type_id)
on update cascade
);

create table Fines(
Fine_id int primary key auto_increment,
Violation_id int not null,
Fine_amount decimal(10,2) not null,
Due_date date not null,
Fine_status varchar(20),
foreign key (Violation_id) references Violations(Violation_id)
on update cascade
);

create table Payments(
Payment_id int primary key auto_increment,
Fine_id int not null,
Payment_date datetime not null,
Amount_paid decimal(10,2) not null,
Payment_method varchar(30),
Transaction_id varchar(100) unique,
foreign key (Fine_id) references Fines(Fine_id)
on update cascade
);

create table Accidents(
Accident_id int primary key auto_increment,
Driver_id varchar(10) not null,
Vehicle_no varchar(30) not null,
Accident_date datetime not null,
Location varchar(150) not null,
Accident_type varchar(50),
Severity varchar(20),
Vehicles_involved int,
Injuries int default 0,
Deaths int default 0,
Description varchar(255),
foreign key (Driver_id) references Drivers(Driver_id)
on update cascade,
foreign key (Vehicle_no) references Vehicles(Vehicle_no)
on update cascade
);

create table Road_Safety_Reports(
Report_id int primary key auto_increment,
Location varchar(150) not null,
Report_date date not null,
Risk_level varchar(20),
Violation_count int default 0,
Accident_count int default 0,
Recommendation varchar(255)
);