-- Schema-only CREATE TABLE extracts; seed data and conditional bootstrap removed.
CREATE TABLE VaiTro (
        MaVaiTro  INT            IDENTITY(1,1) PRIMARY KEY,
        TenVaiTro NVARCHAR(100)  NOT NULL
    );

CREATE TABLE NhanVien (
        MaNV          INT              IDENTITY(1,1) PRIMARY KEY,
        HoTen         NVARCHAR(150)    NOT NULL,
        AnhKhuonMat   NVARCHAR(MAX)    NULL,
        MaVaiTro      INT              NULL,
        CONSTRAINT FK_NhanVien_VaiTro
            FOREIGN KEY (MaVaiTro) REFERENCES VaiTro(MaVaiTro)
    );

CREATE TABLE TaiKhoan (
        MaTK        INT           IDENTITY(1,1) PRIMARY KEY,
        MaNV        INT           NOT NULL,
        TenDangNhap VARCHAR(50)   NOT NULL UNIQUE,
        MatKhau     VARCHAR(255)  NOT NULL,
        CONSTRAINT FK_TaiKhoan_NhanVien
            FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV)
    );

CREATE TABLE ThietBi (
        MaTB      INT            IDENTITY(1,1) PRIMARY KEY,
        LoaiTB    NVARCHAR(200)  NULL,
        TrangThai NVARCHAR(100)  NULL
    );

CREATE TABLE LichSuSucKhoe (
        MaSK     INT      IDENTITY(1,1) PRIMARY KEY,
        MaNV     INT      NOT NULL,
        NhipTim  INT      NULL,
        SpO2     FLOAT    NULL,
        ThoiGian DATETIME DEFAULT GETDATE(),
        CONSTRAINT FK_SucKhoe_NhanVien
            FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV)
    );

CREATE TABLE DanhMucBieuHien (
        MaBieuHien  INT            IDENTITY(1,1) PRIMARY KEY,
        TenBieuHien NVARCHAR(100)  NOT NULL,
        MoTa        NVARCHAR(255)  NULL
    );

CREATE TABLE LichSuTrangThai (
        MaTT        INT      IDENTITY(1,1) PRIMARY KEY,
        MaNV        INT      NOT NULL,
        MaBieuHien  INT      NOT NULL DEFAULT 1,
        ThoiGian    DATETIME DEFAULT GETDATE(),
        CONSTRAINT FK_TrangThai_NhanVien
            FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV),
        CONSTRAINT FK_TrangThai_BieuHien
            FOREIGN KEY (MaBieuHien) REFERENCES DanhMucBieuHien(MaBieuHien)
    );

CREATE TABLE LoaiCanhBao (
        MaLoaiCB  INT            IDENTITY(1,1) PRIMARY KEY,
        TenLoaiCB NVARCHAR(100)  NOT NULL
    );

CREATE TABLE CanhBao (
        MaCB      INT            IDENTITY(1,1) PRIMARY KEY,
        MaNV      INT            NOT NULL,
        MaLoaiCB  INT            NOT NULL DEFAULT 1,
        NoiDung   NVARCHAR(255)  NULL,
        ThoiGian  DATETIME       DEFAULT GETDATE(),
        MaTT      INT            NULL,
        MaTB      INT            NULL,
        CONSTRAINT FK_CanhBao_NhanVien
            FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV),
        CONSTRAINT FK_CanhBao_LoaiCanhBao
            FOREIGN KEY (MaLoaiCB) REFERENCES LoaiCanhBao(MaLoaiCB),
        CONSTRAINT FK_CanhBao_TrangThai
            FOREIGN KEY (MaTT) REFERENCES LichSuTrangThai(MaTT),
        CONSTRAINT FK_CanhBao_ThietBi
            FOREIGN KEY (MaTB) REFERENCES ThietBi(MaTB)
    );

CREATE TABLE CaLamViec (
        MaCa       INT            IDENTITY(1,1) PRIMARY KEY,
        TenCa      NVARCHAR(100)  NOT NULL,
        GioBatDau  TIME           NOT NULL,
        GioKetThuc TIME           NOT NULL
    );

CREATE TABLE PhanCaNhanVien (
        MaPhanCa    INT  IDENTITY(1,1) PRIMARY KEY,
        MaNV        INT  NOT NULL,
        MaCa        INT  NOT NULL,
        NgayLamViec DATE NOT NULL,
        CONSTRAINT FK_PhanCa_NhanVien
            FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV),
        CONSTRAINT FK_PhanCa_CaLamViec
            FOREIGN KEY (MaCa) REFERENCES CaLamViec(MaCa),
        CONSTRAINT UQ_PhanCa_NV_Ngay
            UNIQUE (MaNV, NgayLamViec)
    );

CREATE TABLE ChamCong (
        MaCC    INT       IDENTITY(1,1) PRIMARY KEY,
        MaNV    INT       NOT NULL,
        GioVao  DATETIME  NULL,
        GioRa   DATETIME  NULL,
        MaTB    INT       NULL,
        MaCa    INT       NULL,
        CONSTRAINT FK_ChamCong_NhanVien
            FOREIGN KEY (MaNV) REFERENCES NhanVien(MaNV),
        CONSTRAINT FK_ChamCong_ThietBi
            FOREIGN KEY (MaTB) REFERENCES ThietBi(MaTB),
        CONSTRAINT FK_ChamCong_CaLamViec
            FOREIGN KEY (MaCa) REFERENCES CaLamViec(MaCa)
    );
