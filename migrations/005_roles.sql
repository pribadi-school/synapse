-- Two more roles. Both may do whatever Staff may.
ALTER TABLE users MODIFY role ENUM('teacher','staff','counselor','divhead','leader','itmarketing','administration') NOT NULL DEFAULT 'teacher';
ALTER TABLE apps MODIFY roles VARCHAR(120) NOT NULL DEFAULT '';
-- Apps that were limited to Staff stay open to the people who move out of it.
UPDATE apps SET roles = CONCAT(roles, ',itmarketing,administration') WHERE FIND_IN_SET('staff', roles) > 0;
UPDATE users SET role = 'itmarketing' WHERE role = 'staff' AND title IN ('IT & Creative Media', 'Digital Marketing Coordinator', 'Public Relation');
UPDATE users SET role = 'administration' WHERE role = 'staff' AND title IN ('Secretary', 'Front Office', 'Accountant', 'Admission');
